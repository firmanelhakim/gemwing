/**
 * Every tunable number in the game lives here.
 *
 * The simulation runs at a fixed virtual resolution and is letterboxed to fit
 * the viewport, so all values below are in virtual pixels and never need to
 * account for device size or DPR.
 */

/** Virtual resolution. Portrait, mobile-first. */
export const VW = 450;
export const VH = 800;

/** Fixed simulation step. 120 Hz keeps collision crisp at high scroll speeds. */
export const DT = 1 / 120;

/** Guard against the spiral-of-death when a tab is backgrounded. */
export const MAX_FRAME_TIME = 0.25;

/** ---- Layout -------------------------------------------------------------
 * The screen splits into three stacked regions:
 *   HUD      score, power charges
 *   CORRIDOR the flyable area: pipes, bird, gems
 *   BOARD    the docked 6x6 match-3 field
 */
export const HUD_H = 56;

/**
 * Minimum touch target, in virtual px.
 *
 * The platform guidance everyone converged on is ~44 CSS px, and at the common
 * phone scale a virtual px is close enough to a CSS px that using it directly
 * is honest. Drawn glyphs are far smaller than this, so hit rects get padded
 * out to it rather than matching the art.
 */
export const TOUCH_MIN = 44;

export const CORRIDOR_Y = HUD_H;
export const CORRIDOR_H = 468;
export const CORRIDOR_BOTTOM = CORRIDOR_Y + CORRIDOR_H;

/** Bands: the corridor is sliced horizontally; the bird's band picks a column. */
export const BAND_COUNT = 6;
export const BAND_H = CORRIDOR_H / BAND_COUNT;

export const BOARD_COLS = 6;
export const BOARD_ROWS = 6;
export const CELL = 42;
export const BOARD_W = BOARD_COLS * CELL;
export const BOARD_H = BOARD_ROWS * CELL;
export const BOARD_X = (VW - BOARD_W) / 2;
export const BOARD_Y = CORRIDOR_BOTTOM + 24;

/** ---- Bird ---------------------------------------------------------------
 * Flap sets velocity rather than adding to it. That discontinuity is what
 * makes Flappy feel crisp. An additive impulse lets taps stack into a
 * floaty double-jump and the whole game goes mushy.
 */
export const BIRD_X = 122;
export const BIRD_R = 13;
export const GRAVITY = 1500;
export const FLAP_V = -430;
export const TERMINAL_V = 700;

/** Tilt is derived from vertical velocity, then eased toward the target. */
export const TILT_UP = -0.42;
export const TILT_DOWN = 1.15;
export const TILT_EASE = 9;

/** Squash-and-stretch response to flapping. */
export const SQUASH_DECAY = 7.5;

/** ---- Terrain ------------------------------------------------------------ */
export const PIPE_W = 62;
/** Minimum solid pipe above and below a gap, so gaps never touch the edge. */
export const PIPE_MARGIN = 46;

/** ---- Difficulty ---------------------------------------------------------
 * Ramps scroll speed and gap size, never randomness. A player who dies should
 * always be able to name the mistake.
 *
 * The colour ramp is the board's difficulty knob, and it is steeper than it
 * looks. Simulation of 45 drops on a 6x6 board:
 *
 *   colours   blind match%   expert match%   powers earned (blind / expert)
 *      3          60%             98%              14.4 / 44.5
 *      4          37%             89%               3.7 / 13.4
 *      5          25%             68%               1.5 /  5.4
 *
 * Three colours is off the table as an opening: a player doing nothing
 * deliberate matched on 60% of gems and collected a power every third one, so
 * the first thirty seconds (the part that teaches what the game rewards)
 * taught that nothing in particular is rewarded. Four is the floor.
 */
export interface Tier {
  /** Seconds of elapsed run time at which this tier begins. */
  readonly at: number;
  readonly scroll: number;
  readonly gap: number;
  readonly spacing: number;
  /** How many gem colours are in play. More colours = fewer lucky matches. */
  readonly colors: number;
}

export const TIERS: readonly Tier[] = [
  { at: 0, scroll: 190, gap: 190, spacing: 230, colors: 4 },
  { at: 25, scroll: 215, gap: 175, spacing: 235, colors: 4 },
  { at: 55, scroll: 240, gap: 162, spacing: 245, colors: 5 },
  { at: 90, scroll: 265, gap: 152, spacing: 255, colors: 5 },
  { at: 130, scroll: 283, gap: 146, spacing: 265, colors: 5 },
  { at: 170, scroll: 301, gap: 140, spacing: 275, colors: 5 },
  { at: 210, scroll: 319, gap: 134, spacing: 285, colors: 5 },
  { at: 250, scroll: 337, gap: 130, spacing: 295, colors: 5 },
];

export function tierAt(elapsed: number): Tier {
  let t: Tier = TIERS[0]!;
  for (const candidate of TIERS) {
    if (elapsed >= candidate.at) t = candidate;
    else break;
  }
  return t;
}

/** ---- Feel --------------------------------------------------------------- */
export const SHAKE_DECAY = 5.5;
/** Beat of hang time after a fatal hit before the death screen resolves. */
export const DEATH_HANG = 0.55;
