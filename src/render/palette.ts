/**
 * All colour lives here. A dusk palette (deep indigo sky falling to a warm
 * amber horizon) chosen so saturated gems read loudly against it.
 */

export const SKY_TOP = '#141033';
export const SKY_MID = '#3a2258';
export const SKY_LOW = '#8c3f63';
export const SKY_HORIZON = '#e08a4c';

export const HILL_FAR = '#2a1d47';
export const HILL_NEAR = '#1a1233';
export const GROUND = '#120c26';

export const PIPE_BODY = '#2f8f6f';
export const PIPE_LIGHT = '#46b98d';
export const PIPE_DARK = '#1d6650';
export const PIPE_RIM = '#5fd9a8';

export const BIRD_BODY = '#ffd166';
export const BIRD_SHADE = '#e8a93c';
export const BIRD_WING = '#fff3d0';
export const BIRD_BEAK = '#ff8c42';
export const BIRD_EYE = '#221a2e';

export const HUD_TEXT = '#f4eeff';
export const HUD_DIM = 'rgba(244, 238, 255, 0.45)';

export const BOARD_BG = 'rgba(10, 8, 26, 0.72)';
export const BOARD_CELL = 'rgba(255, 255, 255, 0.045)';
export const BOARD_EDGE = 'rgba(255, 255, 255, 0.10)';

/** Highlight for the board column the bird's current band maps to. */
export const BAND_HILITE = 'rgba(255, 233, 160, 0.16)';
export const BAND_LINE = 'rgba(255, 233, 160, 0.30)';

/**
 * Scoring-target colours, as RGB triples because both the corridor markers and
 * the board tints composite them at several different alphas.
 *
 * These two are NOT distinguishable under deuteranopia. Simulated, they land
 * on near-identical yellows at 1.43:1 luminance contrast. That is deliberate to
 * leave alone rather than a bug to fix by re-hueing: green-for-good and
 * gold-for-great is worth keeping for the majority who can see it, and any
 * other pair still fails for *some* form of colour blindness.
 *
 * The distinction is therefore carried by shape in both places that use them,
 * a segmented tab in the corridor and a doubled border on the board, so colour
 * is a redundant channel rather than the only one. Same principle as the gem
 * silhouettes in draw-gems.ts. See accessibility.test.ts.
 */
export const BAND_MARK = [61, 220, 132] as const;
export const BAND_MARK_STRONG = [255, 210, 63] as const;
