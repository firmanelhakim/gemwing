/**
 * World-space gems: the things you fly through to feed the board.
 *
 * A gem lives in one of three states. Free gems scroll with the world.
 * Collecting one starts a Flying gem, a bezier arc from the pickup point to
 * the top of its target column, and only when that arc lands does the gem
 * enter the board.
 *
 * The arc is not decoration. It is the feedback that answers "which column did
 * that go into?", and the player has to be able to read the answer while still
 * flying. Committing the column at pickup time (rather than on landing) is what
 * makes the answer trustworthy: the destination never changes mid-flight, even
 * though the bird has moved on.
 */
import { Rng } from '../core/rng';
import { Gem, MATCHABLE } from './board';
import {
  VW,
  CORRIDOR_Y,
  BAND_H,
  BAND_COUNT,
  BOARD_X,
  BOARD_Y,
  CELL,
  BIRD_X,
  BIRD_R,
  type Tier,
} from './config';
import { FLOOR_Y } from './terrain';

export const GEM_R = 11;
/** Generous pickup: a near miss that reads as a hit is worse than a free grab. */
export const PICKUP_R = GEM_R + BIRD_R + 4;

/**
 * Vertical pickup reach. The pickup zone is an ELLIPSE, not a circle.
 *
 * ## Why the axes differ
 *
 * The game's premise is "your altitude picks the column". A gem sits at a fixed
 * y, so the set of bands the player can be in when they touch it is bounded by
 * vertical reach, not by intent. With a symmetric PICKUP_R of 28 the window is
 * 56px against a BAND_H of 78, so it usually sits *inside* a single band.
 *
 * Measured over 1674 gems across 25 60s runs, counting a band as a real option
 * only when at least 14px of it is both reachable and survivable:
 *
 *   vertical reach   >=2 usable bands   marked band reachable
 *        28 (56px)         32.6%                40.9%
 *        40 (80px)         60.9%                47.5%
 *        44 (88px)         70.5%                49.5%
 *        52 (104px)        89.0%                55.1%
 *
 * At the shipped 28 the premise was false on two gems in three: the player had
 * exactly one executable band and the "choice" was already made for them. This
 * is upstream of the pipe gaps: 44% of gems spawn locked in a gap, but fixing
 * only that would have left the majority case untouched.
 *
 * ## Why 44 and not more
 *
 * Two ceilings, both measured. The escape lane: declining a gem has to stay
 * possible, or a wrong-colour gem becomes mandatory. In the tightest gap the
 * game ships (130px) a centred gem leaves gap/2 - reach of survivable room:
 * 21px at 44, but 13px at 52, below the 14px threshold. 52 makes the deep
 * tiers force-feed. And throughput: a blind bird flying real physics collects
 * 28% more gems at 44, against 43% at 52. The board should speed up somewhat,
 * since more choice should mean more matches, but not double.
 *
 * ## Why only the vertical axis grows
 *
 * Horizontal reach stays at contact distance. Widening it would collect gems
 * the bird visibly flew past, which reads as the game being loose rather than
 * generous. Horizontal reach buys nothing, because the column is chosen
 * by altitude. Same principle as the magnet in attract(): more reach, never
 * less choice.
 */
export const PICKUP_RY = 44;

export interface FreeGem {
  x: number;
  y: number;
  gem: Gem;
  /** Per-gem phase so a field of gems doesn't bob in lockstep. */
  bob: number;
  active: boolean;
}

export interface FlyingGem {
  gem: Gem;
  col: number;
  /** 0..1 progress along the arc. */
  t: number;
  sx: number;
  sy: number;
  /** Control point, giving the arc its lift. */
  cx: number;
  cy: number;
  active: boolean;
}

/** Seconds for a collected gem to reach the board. */
const FLIGHT_TIME = 0.42;

export class GemField {
  free: FreeGem[] = [];
  flying: FlyingGem[] = [];
  private nextSpawnX = 0;

  constructor(private rng: Rng) {
    this.reset();
  }

  reset(): void {
    this.free = [];
    this.flying = [];
    this.nextSpawnX = VW + 200;
  }

  private palette(tier: Tier): readonly Gem[] {
    return MATCHABLE.slice(0, tier.colors);
  }

  step(dt: number, scroll: number, tier: Tier, gapAt: (x: number) => [number, number] | null): void {
    for (const g of this.free) {
      if (!g.active) continue;
      g.x -= scroll * dt;
      g.bob += dt * 2.4;
      if (g.x < -30) g.active = false;
    }

    for (const f of this.flying) {
      if (!f.active) continue;
      f.t += dt / FLIGHT_TIME;
      if (f.t >= 1) f.t = 1;
    }

    this.nextSpawnX -= scroll * dt;
    if (this.nextSpawnX <= VW) {
      this.spawn(this.nextSpawnX, tier, gapAt);
      // Spacing is in world units, so gem density stays constant as the
      // scroll speed ramps. Otherwise later tiers would drown the board.
      this.nextSpawnX += this.rng.range(150, 215);
    }
  }

  /**
   * Place one gem. If a pipe gap sits near the spawn X, the gem goes inside it
   * (constrained placement, decided by where the gap is); otherwise it goes
   * anywhere in the corridor (free placement, the player's choice).
   *
   * That mix is the intended rhythm: forced columns under pressure, free
   * columns in the calm between pipes.
   */
  private spawn(x: number, tier: Tier, gapAt: (x: number) => [number, number] | null): void {
    const colors = this.palette(tier);
    const gem = this.rng.pick(colors);
    const gap = gapAt(x);

    let y: number;
    if (gap) {
      const [gy, gh] = gap;
      // Inset so the gem never overlaps a pipe lip, which would make it look
      // collectable at a height that actually kills you.
      const inset = GEM_R + 8;
      y = this.rng.range(gy + inset, gy + gh - inset);
    } else {
      const top = CORRIDOR_Y + GEM_R + 10;
      const bottom = FLOOR_Y - GEM_R - 10;
      y = this.rng.range(top, bottom);
    }

    const slot = this.free.find((g) => !g.active);
    if (slot) {
      slot.x = x;
      slot.y = y;
      slot.gem = gem;
      slot.bob = this.rng.range(0, Math.PI * 2);
      slot.active = true;
    } else {
      this.free.push({ x, y, gem, bob: this.rng.range(0, Math.PI * 2), active: true });
    }
  }

  /**
   * Collect any gem overlapping the bird. Returns the launched arcs so the
   * caller can play audio; the board is fed later, when each arc lands.
   */
  collect(birdY: number): FlyingGem[] {
    const launched: FlyingGem[] = [];

    for (const g of this.free) {
      if (!g.active) continue;
      const dx = (g.x - BIRD_X) / PICKUP_R;
      const dy = (drawY(g) - birdY) / PICKUP_RY;
      if (dx * dx + dy * dy > 1) continue;

      g.active = false;

      // The column is decided by the bird's band AT PICKUP, not on landing.
      const band = bandOf(birdY);
      launched.push(this.launch(g.x, drawY(g), g.gem, band));
    }

    return launched;
  }

  private launch(sx: number, sy: number, gem: Gem, col: number): FlyingGem {
    const tx = BOARD_X + col * CELL + CELL / 2;
    // Arc up and over toward the column, so the path is legible as "going
    // there" rather than a straight line that could read as either.
    const cx = (sx + tx) / 2;
    const cy = Math.min(sy, BOARD_Y) - 70;

    const slot = this.flying.find((f) => !f.active);
    if (slot) {
      slot.gem = gem;
      slot.col = col;
      slot.t = 0;
      slot.sx = sx;
      slot.sy = sy;
      slot.cx = cx;
      slot.cy = cy;
      slot.active = true;
      return slot;
    }
    const f: FlyingGem = { gem, col, t: 0, sx, sy, cx, cy, active: true };
    this.flying.push(f);
    return f;
  }

  /** Arcs that finished this step. Caller drops these into the board. */
  collectLanded(): FlyingGem[] {
    const landed: FlyingGem[] = [];
    for (const f of this.flying) {
      if (f.active && f.t >= 1) {
        f.active = false;
        landed.push(f);
      }
    }
    return landed;
  }

  /**
   * Magnet pull. Free gems within `radius` of the bird drift toward it.
   *
   * The pull is deliberately partial rather than an instant vacuum: the gem
   * still has to be flown near, and critically the player still chooses the
   * altitude they meet it at, which is the choice that picks the column. A
   * power that grabbed everything automatically would remove the decision the
   * whole game is built on and replace it with free points.
   */
  attract(birdY: number, radius: number, dt: number): void {
    for (const g of this.free) {
      if (!g.active) continue;
      const dx = g.x - BIRD_X;
      const dy = g.y - birdY;
      const d2 = dx * dx + dy * dy;
      if (d2 > radius * radius || d2 < 1) continue;

      const d = Math.sqrt(d2);
      // Falls off with distance, so nearby gems snap and far ones merely lean.
      const pull = (1 - d / radius) * 260 * dt;
      g.x -= (dx / d) * pull;
      g.y -= (dy / d) * pull;
    }
  }

  /**
   * The next gem the player is likely to reach: the nearest one still ahead
   * of the bird. Drives the match preview, so targets can be shown while
   * there's still time to fly to them.
   */
  upcoming(): FreeGem | null {
    let best: FreeGem | null = null;
    let bestX = Infinity;
    for (const g of this.free) {
      if (!g.active) continue;
      if (g.x < BIRD_X - GEM_R) continue;
      if (g.x < bestX) {
        bestX = g.x;
        best = g;
      }
    }
    return best;
  }
}

/** Quadratic bezier position for a flying gem. */
export function flyingPos(f: FlyingGem): [number, number] {
  const tx = BOARD_X + f.col * CELL + CELL / 2;
  const ty = BOARD_Y - 18;
  // Ease-out so the gem decelerates into the column rather than slamming in.
  const t = 1 - (1 - f.t) * (1 - f.t);
  const u = 1 - t;
  const x = u * u * f.sx + 2 * u * t * f.cx + t * t * tx;
  const y = u * u * f.sy + 2 * u * t * f.cy + t * t * ty;
  return [x, y];
}

/** Rendered Y of a free gem, including its idle bob. */
export function drawY(g: FreeGem): number {
  return g.y + Math.sin(g.bob) * 3;
}

export function bandOf(y: number): number {
  const rel = (y - CORRIDOR_Y) / BAND_H;
  return Math.max(0, Math.min(BAND_COUNT - 1, Math.floor(rel)));
}
