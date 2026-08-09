/**
 * Match preview: which columns would score if the next gem went there.
 *
 * ## Why this exists
 *
 * Measured on the live board: a scoring column exists on 78% of drops at five
 * colours, but only 1.79 of the 6 columns actually score. So the opportunity is
 * nearly always present, and blind guessing finds it about 30% of the time.
 *
 * That combination is the worst case for a player. The skill ceiling is real
 * (simulation showed aiming doubles the match rate), but the information needed
 * to aim was only obtainable by mentally simulating six column pushes with
 * cascades, at 60fps, while dodging pipes. The result is a game that rewards
 * skill nobody can express, which reads to the player as "I don't know how to
 * get better."
 *
 * So the game does the search and shows the answer. The remaining challenge is
 * FLYING to the right band in time, which is the skill this game is actually
 * about. Reading the board was never meant to be the hard part.
 *
 * This is computed once per collected gem, not per frame. A full evaluation is
 * 6 speculative pushes with cascade resolution, which is far too expensive to
 * run every frame on a phone.
 */
import { Board, type Gem, type GemSource } from './board';

export interface ColumnPreview {
  /** Gems cleared if the pending gem is pushed here. 0 means no match. */
  clears: number;
  /** Chain links produced. 2+ is worth signalling more loudly. */
  chain: number;
}

/**
 * Evaluate every column for a given gem.
 *
 * The board is snapshotted and restored around each trial so this has no
 * effect on real state. The GemSource is a deterministic replay of the same
 * seed for every column, so columns are compared fairly. Otherwise a column
 * evaluated later would draw different refill gems and could look better or
 * worse purely by luck.
 */
export function previewColumns(
  board: Board,
  gem: Gem,
  sourceFor: () => GemSource,
): ColumnPreview[] {
  const out: ColumnPreview[] = [];
  const snap = board.snapshot();

  for (let c = 0; c < board.cols; c++) {
    const res = board.push(c, gem, sourceFor());
    let clears = 0;
    for (const link of res.links) clears += link.cleared.length;
    out.push({ clears, chain: res.links.length });
    board.restore(snap);
  }

  return out;
}

/** Index of the best-scoring column, or -1 when nothing scores. */
export function bestColumn(previews: readonly ColumnPreview[]): number {
  let best = -1;
  let bestClears = 0;
  for (let i = 0; i < previews.length; i++) {
    const p = previews[i]!;
    if (p.clears > bestClears) {
      bestClears = p.clears;
      best = i;
    }
  }
  return best;
}

/**
 * Smallest clear worth putting a marker in the corridor for.
 *
 * A bare 3-gem match is the floor: it's what happens by accident, it earns no
 * power, and it scores least. Everything above it is a real opportunity.
 */
export const MARKER_MIN_CLEARS = 4;

/**
 * Whether a column is worth signalling *in the corridor*.
 *
 * ## Why markers are thresholded
 *
 * Playtest report: the band targets read as "follow the arrow" rather than as a
 * decision, because dodging pipes takes all the attention there is. Measured on
 * the live board, showing every scoring column meant:
 *
 *   - 2.26 of 6 bands lit per gem at 4 colours, and 94% of gems had at least
 *     one marker
 *   - 52% of those markers were bare 3-gem clears, the floor
 *
 * So on nearly every gem, a third of the screen glowed, and half of what
 * glowed was the least valuable thing the board can produce. A signal present
 * that often isn't a signal; it's wallpaper, and the only sane response to
 * wallpaper is to fly at whichever patch is nearest. That's exactly the
 * behaviour reported. Note it isn't a *reading* problem, so showing the
 * same markers only between pipes would not have fixed it. The markers
 * themselves had to get rarer.
 *
 * Thresholding at 4+ (or any chain) takes it to 1.05 bands per gem and 68% of
 * gems, measured. Roughly one target at a time, on two gems in three. That's
 * an event, and an event is something you can decide about, including
 * deciding it isn't worth the pipe you'd have to dive past, which is the
 * decision the whole design is meant to offer.
 *
 * The board's own column tints are NOT thresholded. Between pipes there's time
 * to read detail, and there the full picture is useful.
 */
export function worthShowing(p: ColumnPreview): boolean {
  return p.clears >= MARKER_MIN_CLEARS || p.chain >= 2;
}
