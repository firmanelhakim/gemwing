/**
 * Seeded PRNG (mulberry32): small, fast, and good enough for level generation.
 *
 * Everything procedural draws from one of these so a seed fully determines a
 * run. That makes daily challenges and bug repros possible.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Uniform in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Uniform integer in [min, max]. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length - 1)]!;
  }
}

/**
 * Seed derived from today's date, so every player gets the same daily run.
 *
 * UTC, deliberately. A local-date seed would give players in different zones
 * different "todays", so a shared score would be a comparison against a run
 * nobody else could have played. One global rollover instant is worth the
 * players who see the day change at an odd local hour.
 */
export function dailySeed(d = new Date()): number {
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}
