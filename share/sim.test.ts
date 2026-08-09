import { describe, it, expect } from 'vitest';
import { findFrame, newRun, previewsFor, runTo, scoreFrame, step, SEARCH_TIME } from './sim';
import { DT, CORRIDOR_Y, CORRIDOR_BOTTOM, BIRD_R, VW, VH } from '../src/game/config';

/**
 * The share card is generated in a browser, but the part that can actually be
 * wrong is the simulation: whether the autopilot survives long enough to
 * produce candidates, and whether the frame it picks shows the mechanic. Both
 * are checkable in Node, so they are checked here rather than by squinting at
 * a PNG.
 */

describe('share card frame search', () => {
  it('is deterministic', () => {
    const a = findFrame();
    const b = findFrame();
    expect(a).toEqual(b);
  });

  it('keeps the bird alive through the whole search', () => {
    // The autopilot nudges clear of collisions rather than dying, so the real
    // check is that it never leaves the corridor. A bird outside it would
    // still generate frames, just unusable ones.
    const run = newRun();
    let elapsed = 0;
    while (elapsed < SEARCH_TIME) {
      step(run, elapsed);
      elapsed += DT;
      expect(run.bird.y).toBeGreaterThanOrEqual(CORRIDOR_Y);
      expect(run.bird.y).toBeLessThanOrEqual(CORRIDOR_BOTTOM);
    }
  });

  it('picks a frame with a gem mid-arc, which is the mechanic', () => {
    // The whole point of the card. If no frame in 45s has a gem between the
    // corridor and the board, the card shows two unrelated games stacked and
    // the generator needs rethinking, not retuning.
    const best = findFrame();
    const run = runTo(best.t);
    const midArc = run.gems.flying.filter((f) => f.active && f.t > 0.2 && f.t < 0.8);
    expect(midArc.length).toBeGreaterThan(0);
  });

  it('picks a frame with at least one scoring column marked', () => {
    const best = findFrame();
    const run = runTo(best.t);
    const previews = previewsFor(run, best.t);
    expect(previews).not.toBeNull();
    expect(previews!.some((p) => p.clears > 0)).toBe(true);
  });

  it('places everything it draws inside the visible area', () => {
    const best = findFrame();
    const run = runTo(best.t);
    expect(run.bird.y - BIRD_R).toBeGreaterThan(CORRIDOR_Y);
    expect(run.bird.y + BIRD_R).toBeLessThan(CORRIDOR_BOTTOM);
    for (const f of run.gems.flying) {
      if (!f.active) continue;
      expect(f.col).toBeGreaterThanOrEqual(0);
      expect(f.col).toBeLessThan(run.board.cols);
    }
  });

  it('replays to the same state it scored', () => {
    // findFrame() scores during one pass and card.ts redraws in a second one.
    // If those disagree, the card shows a frame nobody chose.
    const best = findFrame();
    const run = runTo(best.t);
    expect(scoreFrame(run, previewsFor(run, best.t))).toBeCloseTo(best.score, 6);
  });

  it('fills the board it hands to the renderer', () => {
    // The conveyor board is full by construction. An empty cell at draw time
    // would mean the card caught a state the game never shows.
    const run = runTo(findFrame().t);
    for (let r = 0; r < run.board.rows; r++) {
      for (let c = 0; c < run.board.cols; c++) {
        expect(run.board.get(r, c)).not.toBe(0);
      }
    }
  });

  it('keeps the play area at the aspect the card composer assumes', () => {
    // compose() hardcodes a portrait frame scaled to 0.82. A change to the
    // virtual resolution would silently reshape the card.
    expect(VW).toBe(450);
    expect(VH).toBe(800);
  });
});
