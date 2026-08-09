/**
 * Hit-stop: the brief time dilation on a big moment.
 *
 * Fighting games call this hitlag. A big event freezes or slows the world for
 * a fraction of a second, and the pause is what makes the hit land: the eye
 * gets a moment to register scale before the world moves on.
 *
 * Distinct from the chrono power, which is a strategic four seconds the player
 * spends. This is 150 milliseconds they don't control and barely notice, and
 * it exists purely so a 4-chain feels bigger than a 2-chain rather than merely
 * scoring more.
 */

export class HitStop {
  /** Seconds remaining. */
  private left = 0;
  private total = 0;
  /** How far time is slowed at the peak. 0 would be a full freeze. */
  private depth = 0.12;

  /**
   * Request a pinch. Longer requests win over shorter ones rather than
   * summing, so a cascade of events can't stack into a visible stall.
   */
  hit(duration: number, depth = 0.12): void {
    if (duration > this.left) {
      this.left = duration;
      this.total = duration;
      this.depth = depth;
    }
  }

  /** Advances on real time. A pinch that slowed its own clock would never end. */
  step(dt: number): void {
    if (this.left > 0) this.left = Math.max(0, this.left - dt);
  }

  /**
   * Current time scale.
   *
   * Eases back to full speed rather than snapping. A hard resume reads as a
   * dropped frame, which is the exact impression this is meant to avoid.
   */
  scale(): number {
    if (this.left <= 0) return 1;
    const t = this.left / this.total;
    return this.depth + (1 - this.depth) * (1 - t) * (1 - t);
  }

  clear(): void {
    this.left = 0;
  }

  active(): boolean {
    return this.left > 0;
  }
}

/** Pinch duration for a chain of n links. Nothing below 2, since most matches are 1. */
export function chainPinch(chain: number): number {
  if (chain < 2) return 0;
  return Math.min(0.34, 0.07 + chain * 0.055);
}
