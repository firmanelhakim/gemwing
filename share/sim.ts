/**
 * Frame search for the share card.
 *
 * Kept apart from card.ts so it can run in Node: nothing here touches a
 * canvas, which means the part most likely to be wrong (does the autopilot
 * survive? does it ever produce a frame with a gem mid-arc?) is testable
 * without a browser. card.ts owns everything that draws.
 */
import { Rng } from '../src/core/rng';
import { Bird } from '../src/game/bird';
import { Terrain, FLOOR_Y } from '../src/game/terrain';
import { GemField } from '../src/game/gems';
import { Board, Gem, MATCHABLE } from '../src/game/board';
import { previewColumns, type ColumnPreview } from '../src/game/preview';
import { BoardView } from '../src/render/draw-board';
import {
  VW,
  DT,
  BOARD_COLS,
  BOARD_ROWS,
  CORRIDOR_Y,
  CORRIDOR_BOTTOM,
  PIPE_W,
  BIRD_X,
  BIRD_R,
  tierAt,
} from '../src/game/config';

/**
 * Fixed seed, so regenerating the card gives the identical image. A card that
 * changed every run would make "did the art actually change?" unanswerable in
 * a diff.
 */
export const SEED = 0x5eed;

/** Seconds of simulated run to search for a frame worth showing. */
export const SEARCH_TIME = 45;

export interface Frame {
  score: number;
  t: number;
}

/**
 * One simulated run.
 *
 * Rebuilt from scratch for the replay pass rather than snapshotted, because
 * the object graph holds pooled arrays that a shallow copy would alias.
 */
export function newRun() {
  const rng = new Rng(SEED);
  const bird = new Bird();
  const terrain = new Terrain(rng);
  const gems = new GemField(rng);
  const board = new Board(BOARD_ROWS, BOARD_COLS);
  const view = new BoardView();

  const gemSource = (): Gem => MATCHABLE[rng.int(0, tierAt(0).colors - 1)]!;
  board.seed(gemSource);

  return { rng, bird, terrain, gems, board, view, gemSource };
}

export type Run = ReturnType<typeof newRun>;

/** Pipe gap lookup, mirroring the one main.ts hands to GemField.step(). */
function gapAt(run: Run, x: number): [number, number] | null {
  for (const p of run.terrain.pipes) {
    if (!p.active) continue;
    if (x > p.x - 40 && x < p.x + PIPE_W + 40) return [p.gapY, p.gapH];
  }
  return null;
}

/**
 * Fly the bird well enough to survive, since a dead bird makes no frames.
 *
 * This is not the game's AI (the game has none). It aims at the centre of the
 * nearest upcoming gap and flaps when it drifts below the aim line, which is
 * crude but adequate: the card only needs the simulation to keep producing
 * scenes, not to play well.
 */
function autopilot(run: Run): void {
  const { bird, terrain } = run;
  let target = CORRIDOR_Y + (CORRIDOR_BOTTOM - CORRIDOR_Y) * 0.45;
  let nearest = Infinity;
  for (const p of terrain.pipes) {
    if (!p.active || p.x + PIPE_W < BIRD_X) continue;
    if (p.x < nearest) {
      nearest = p.x;
      target = p.gapY + p.gapH / 2;
    }
  }
  // Flap early: gravity means aiming at the target exactly always undershoots.
  if (bird.y > target - 8 && bird.vy > -40) bird.flap();
}

/** Advance one simulation step. A trimmed main.ts step(), flying phase only. */
export function step(run: Run, elapsed: number): void {
  const { bird, terrain, gems, board, view, gemSource } = run;
  const tier = tierAt(elapsed);

  autopilot(run);
  bird.step(DT);
  terrain.step(DT, tier.scroll, tier);
  gems.step(DT, tier.scroll, tier, (x) => gapAt(run, x));
  view.step(DT);

  terrain.collectPassed();
  gems.collect(bird.y);

  for (const f of gems.collectLanded()) {
    board.push(f.col, f.gem, gemSource);
    view.pop(0, f.col, BOARD_COLS);
  }

  // Nudge clear of a fatal hit rather than ending the search. The autopilot is
  // not good enough to never touch a pipe, and a frame search that dies at 12
  // seconds has a much worse pool to choose from.
  if (terrain.collides(bird.y)) {
    terrain.vaporize(PIPE_W + 40);
    bird.y = Math.min(bird.y, FLOOR_Y - BIRD_R - 30);
    bird.vy = -260;
  }
}

/** Deterministic preview source, matching main.ts previewSource(). */
export function previewSource(elapsed: number) {
  const colors = tierAt(elapsed).colors;
  const local = new Rng(0x9e3779b9);
  return (): Gem => MATCHABLE[local.int(0, colors - 1)]!;
}

/** Previews for the gem currently approaching the bird, or null if none is. */
export function previewsFor(run: Run, elapsed: number): ColumnPreview[] | null {
  const next = run.gems.upcoming();
  if (!next) return null;
  return previewColumns(run.board, next.gem, () => previewSource(elapsed));
}

/**
 * Score a frame on how well it explains the game to someone who has never
 * seen it.
 *
 * The card has one job: show that altitude picks the column. So the frame it
 * wants is a gem mid-arc between the corridor and the board, band markers lit,
 * and a pipe close enough to read as danger. Every weight below is a clause of
 * that sentence.
 */
export function scoreFrame(run: Run, previews: readonly ColumnPreview[] | null): number {
  let s = 0;

  // A gem mid-flight is the whole mechanic in one shape. Peak value near the
  // middle of the arc, where it is unambiguously between the two layers.
  for (const f of run.gems.flying) {
    if (!f.active) continue;
    s += 100 * (1 - Math.abs(f.t - 0.5) * 2);
  }

  // Lit band markers show the game telling you where to fly.
  if (previews) {
    for (const p of previews) {
      if (p.clears > 0) s += p.chain >= 2 ? 30 : 15;
    }
  }

  // Free gems in the corridor, so the card shows something to fly toward.
  for (const g of run.gems.free) {
    if (g.active && g.x > 0 && g.x < VW) s += 8;
  }

  // A pipe on screen and ahead of the bird reads as pressure.
  for (const p of run.terrain.pipes) {
    if (p.active && p.x > BIRD_X - 20 && p.x < VW) s += 20;
  }

  // Keep the bird off the extremes: pinned to the ceiling or scraping the
  // floor reads as a mistake rather than as flight.
  const rel = (run.bird.y - CORRIDOR_Y) / (CORRIDOR_BOTTOM - CORRIDOR_Y);
  if (rel > 0.15 && rel < 0.8) s += 25;

  return s;
}

/** Search the run for the best frame, and report when it happened. */
export function findFrame(): Frame {
  const run = newRun();
  let best: Frame = { score: -1, t: 0 };
  let elapsed = 0;

  while (elapsed < SEARCH_TIME) {
    step(run, elapsed);
    elapsed += DT;
    const score = scoreFrame(run, previewsFor(run, elapsed));
    if (score > best.score) best = { score, t: elapsed };
  }
  return best;
}

/** Replay to a given time and hand back the run in that state. */
export function runTo(t: number): Run {
  const run = newRun();
  let elapsed = 0;
  while (elapsed < t) {
    step(run, elapsed);
    elapsed += DT;
  }
  return run;
}
