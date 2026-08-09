/**
 * Bird physics.
 *
 * The one rule that matters: flapping SETS vertical velocity rather than
 * adding to it. An additive impulse lets rapid taps stack into an
 * ever-accelerating climb, which feels floaty and removes all the tension.
 * Setting it makes every tap produce the identical, predictable arc, and that
 * discontinuity is the entire feel of the genre.
 */
import {
  BIRD_X,
  BIRD_R,
  GRAVITY,
  FLAP_V,
  TERMINAL_V,
  TILT_UP,
  TILT_DOWN,
  TILT_EASE,
  SQUASH_DECAY,
  CORRIDOR_Y,
  CORRIDOR_BOTTOM,
  BAND_H,
  BAND_COUNT,
} from './config';

export class Bird {
  x = BIRD_X;
  y = 0;
  vy = 0;
  tilt = 0;

  /** Position at the previous simulation step, for render interpolation. */
  prevY = 0;
  prevTilt = 0;

  /** 0 at rest; spikes on flap and decays. Drives squash-and-stretch. */
  squash = 0;
  /** Advances while flapping to animate the wing. */
  wingPhase = 0;

  alive = true;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.y = CORRIDOR_Y + (CORRIDOR_BOTTOM - CORRIDOR_Y) * 0.4;
    this.prevY = this.y;
    this.vy = 0;
    this.tilt = 0;
    this.prevTilt = 0;
    this.squash = 0;
    this.wingPhase = 0;
    this.alive = true;
  }

  flap(): void {
    if (!this.alive) return;
    this.vy = FLAP_V;
    this.squash = 1;
    this.wingPhase = 0;
  }

  step(dt: number): void {
    this.prevY = this.y;
    this.prevTilt = this.tilt;

    this.vy = Math.min(this.vy + GRAVITY * dt, TERMINAL_V);
    this.y += this.vy * dt;

    // The ceiling clamps instead of killing. Dying to an invisible ceiling
    // reads as unfair; being unable to climb past it reads as a wall.
    const top = CORRIDOR_Y + BIRD_R;
    if (this.y < top) {
      this.y = top;
      if (this.vy < 0) this.vy = 0;
    }

    // Tilt tracks velocity, then eases, so the bird rotates smoothly rather
    // than snapping between extremes.
    const t = (this.vy - FLAP_V) / (TERMINAL_V - FLAP_V);
    const target = TILT_UP + (TILT_DOWN - TILT_UP) * clamp01(t);
    this.tilt += (target - this.tilt) * Math.min(1, TILT_EASE * dt);

    this.squash = Math.max(0, this.squash - SQUASH_DECAY * dt);
    this.wingPhase += dt * 14;
  }

  /** Interpolated Y for rendering between two simulation steps. */
  renderY(alpha: number): number {
    return this.prevY + (this.y - this.prevY) * alpha;
  }

  renderTilt(alpha: number): number {
    return this.prevTilt + (this.tilt - this.prevTilt) * alpha;
  }

  /**
   * Which horizontal band the bird occupies. This is the puzzle input.
   * Band 0 is the top of the corridor, band 5 the bottom.
   */
  band(): number {
    const rel = (this.y - CORRIDOR_Y) / BAND_H;
    return Math.max(0, Math.min(BAND_COUNT - 1, Math.floor(rel)));
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
