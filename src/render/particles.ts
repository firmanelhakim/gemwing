/**
 * Particles.
 *
 * A fixed pool, allocated once. Bursts happen at exactly the moments the
 * player is most sensitive to a hitch (a big chain, a crash), so allocating
 * per particle would produce a GC pause precisely when it is most noticeable.
 *
 * When the pool is exhausted, new particles are dropped rather than growing
 * the array. A visual effect is never worth a frame drop, and nobody can count
 * sparks anyway.
 */

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Remaining seconds, and the total it started with, for fade curves. */
  life: number;
  maxLife: number;
  size: number;
  color: string;
  /** Downward acceleration. Sparks fall; motes drift. */
  gravity: number;
  /** Velocity retained per second. Below 1 the particle slows as it travels. */
  drag: number;
  active: boolean;
}

const POOL = 220;

export class Particles {
  readonly items: Particle[] = [];
  /** Round-robin cursor, so a burst can't repeatedly overwrite the same slot. */
  private cursor = 0;

  constructor() {
    for (let i = 0; i < POOL; i++) {
      this.items.push({
        x: 0, y: 0, vx: 0, vy: 0,
        life: 0, maxLife: 1, size: 2,
        color: '#fff', gravity: 0, drag: 1,
        active: false,
      });
    }
  }

  private take(): Particle | null {
    for (let i = 0; i < POOL; i++) {
      const p = this.items[(this.cursor + i) % POOL]!;
      if (!p.active) {
        this.cursor = (this.cursor + i + 1) % POOL;
        return p;
      }
    }
    return null;
  }

  clear(): void {
    for (const p of this.items) p.active = false;
  }

  /**
   * Radial burst. `rand` is injected rather than using Math.random directly so
   * particle spray stays inside the seeded run. A replay that diverges in its
   * sparks is a replay that diverges.
   */
  burst(
    x: number,
    y: number,
    count: number,
    color: string,
    rand: () => number,
    opts: { speed?: number; life?: number; size?: number; gravity?: number } = {},
  ): void {
    const speed = opts.speed ?? 130;
    const life = opts.life ?? 0.5;
    const size = opts.size ?? 2.6;
    const gravity = opts.gravity ?? 420;

    for (let i = 0; i < count; i++) {
      const p = this.take();
      if (!p) return;

      // Jittered even spacing rather than pure random angles: pure random
      // clumps visibly at these counts and reads as a lopsided splat.
      const a = ((i + rand() * 0.8) / count) * Math.PI * 2;
      const s = speed * (0.45 + rand() * 0.75);

      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s;
      p.maxLife = life * (0.7 + rand() * 0.6);
      p.life = p.maxLife;
      p.size = size * (0.6 + rand() * 0.7);
      p.color = color;
      p.gravity = gravity;
      p.drag = 0.86;
      p.active = true;
    }
  }

  /** Directional spray, used for the laser and for shield absorption. */
  jet(
    x: number,
    y: number,
    count: number,
    angle: number,
    spread: number,
    color: string,
    rand: () => number,
    speed = 260,
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.take();
      if (!p) return;

      const a = angle + (rand() - 0.5) * spread;
      const s = speed * (0.4 + rand() * 0.9);

      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s;
      p.maxLife = 0.34 * (0.6 + rand() * 0.8);
      p.life = p.maxLife;
      p.size = 2.2 * (0.6 + rand() * 0.8);
      p.color = color;
      p.gravity = 60;
      p.drag = 0.8;
      p.active = true;
    }
  }

  step(dt: number): void {
    for (const p of this.items) {
      if (!p.active) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }

      // Frame-rate-independent drag: raising the per-second factor to dt keeps
      // the curve identical whether the sim steps at 120 Hz or anything else.
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.items) {
      if (!p.active) continue;
      const t = p.life / p.maxLife;
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      // Shrink as they fade, so the burst reads as dissipating rather than
      // blinking out at full size.
      const s = p.size * (0.35 + t * 0.65);
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  /** Live count, for tests and a perf readout. */
  activeCount(): number {
    let n = 0;
    for (const p of this.items) if (p.active) n++;
    return n;
  }
}
