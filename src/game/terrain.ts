/**
 * Pipe generation and collision.
 *
 * Pipes are a recycled ring of objects rather than a growing array. A run can
 * last minutes and allocating per pipe would hand the GC a steady drip of
 * garbage, which shows up as frame hitches at exactly the wrong moment.
 *
 * Gap placement is constrained by how far the bird can actually climb or fall
 * between two pipes. A gap that's reachable in theory but not at the current
 * scroll speed reads as the game cheating, and the player can't tell the
 * difference between "unfair" and "I was too slow".
 */
import { Rng } from '../core/rng';
import {
  VW,
  PIPE_W,
  PIPE_MARGIN,
  CORRIDOR_Y,
  CORRIDOR_BOTTOM,
  BIRD_R,
  BIRD_X,
  GRAVITY,
  FLAP_V,
  TERMINAL_V,
  type Tier,
} from './config';

export interface Pipe {
  x: number;
  /** Y of the gap's top edge. */
  gapY: number;
  gapH: number;
  /** Set once the bird passes it, so score is only awarded a single time. */
  scored: boolean;
  active: boolean;
}

/** Ground is solid; the corridor floor sits just above it. */
const FLOOR_Y = CORRIDOR_BOTTOM - 14;

export class Terrain {
  pipes: Pipe[] = [];
  private nextX = 0;
  private lastGapCenter = 0;

  constructor(private rng: Rng) {
    this.reset();
  }

  reset(): void {
    this.pipes = [];
    // First pipe sits off-screen right, giving the player a moment to settle
    // into flight before the first real decision.
    this.nextX = VW + 120;
    this.lastGapCenter = (CORRIDOR_Y + FLOOR_Y) / 2;
  }

  step(dt: number, scroll: number, tier: Tier): void {
    for (const p of this.pipes) {
      if (!p.active) continue;
      p.x -= scroll * dt;
      if (p.x + PIPE_W < -20) p.active = false;
    }

    this.nextX -= scroll * dt;
    if (this.nextX <= VW) {
      this.spawn(this.nextX, tier);
      this.nextX += tier.spacing;
    }
  }

  private spawn(x: number, tier: Tier): void {
    const gapH = tier.gap;
    const minCenter = CORRIDOR_Y + PIPE_MARGIN + gapH / 2;
    const maxCenter = FLOOR_Y - PIPE_MARGIN - gapH / 2;

    // How far the bird can travel vertically before reaching the next pipe.
    // Falling is faster than climbing, so the two bounds are asymmetric.
    const travelTime = tier.spacing / tier.scroll;
    const maxClimb = Math.abs(FLAP_V) * travelTime * 0.62;
    const maxFall = Math.min(
      TERMINAL_V * travelTime,
      0.5 * GRAVITY * travelTime * travelTime,
    );

    const lo = Math.max(minCenter, this.lastGapCenter - maxClimb);
    const hi = Math.min(maxCenter, this.lastGapCenter + maxFall);

    // If the reachable window collapsed, fall back to the full legal range
    // rather than emitting a degenerate gap.
    const center = lo < hi ? this.rng.range(lo, hi) : this.rng.range(minCenter, maxCenter);

    this.lastGapCenter = center;

    const pipe = this.pipes.find((p) => !p.active);
    if (pipe) {
      pipe.x = x;
      pipe.gapY = center - gapH / 2;
      pipe.gapH = gapH;
      pipe.scored = false;
      pipe.active = true;
    } else {
      this.pipes.push({
        x,
        gapY: center - gapH / 2,
        gapH,
        scored: false,
        active: true,
      });
    }
  }

  /**
   * Circle-vs-AABB against both halves of every pipe, plus the floor.
   * Uses the standard closest-point test: clamp the circle centre into the
   * rect, then compare squared distance against squared radius.
   */
  collides(birdY: number): boolean {
    if (birdY + BIRD_R >= FLOOR_Y) return true;

    for (const p of this.pipes) {
      if (!p.active) continue;
      // Cheap reject: the bird is fixed on X, so most pipes are never close.
      if (p.x > BIRD_X + BIRD_R || p.x + PIPE_W < BIRD_X - BIRD_R) continue;

      if (
        hitsRect(BIRD_X, birdY, p.x, CORRIDOR_Y, PIPE_W, p.gapY - CORRIDOR_Y) ||
        hitsRect(BIRD_X, birdY, p.x, p.gapY + p.gapH, PIPE_W, FLOOR_Y - (p.gapY + p.gapH))
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Destroy every pipe within `range` ahead of the bird.
   *
   * Vaporised pipes are marked scored before deactivating, so the laser doesn't
   * silently rob the player of the points those pipes were worth. The reward
   * for a match-4 shouldn't come with a hidden penalty.
   *
   * Returns the number destroyed, for the score popup.
   */
  vaporize(range: number): number {
    let n = 0;
    for (const p of this.pipes) {
      if (!p.active) continue;
      if (p.x + PIPE_W < BIRD_X - BIRD_R) continue;
      if (p.x > BIRD_X + range) continue;
      p.scored = true;
      p.active = false;
      n++;
    }
    return n;
  }

  /** Pipes newly passed this step, for scoring. */
  collectPassed(): number {
    let n = 0;
    for (const p of this.pipes) {
      if (p.active && !p.scored && p.x + PIPE_W < BIRD_X - BIRD_R) {
        p.scored = true;
        n++;
      }
    }
    return n;
  }
}

function hitsRect(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  if (rh <= 0) return false;
  const nx = cx < rx ? rx : cx > rx + rw ? rx + rw : cx;
  const ny = cy < ry ? ry : cy > ry + rh ? ry + rh : cy;
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < BIRD_R * BIRD_R;
}

export { FLOOR_Y };
