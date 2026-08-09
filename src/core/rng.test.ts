import { describe, it, expect } from 'vitest';
import { Rng, dailySeed } from './rng';

describe('Rng', () => {
  it('produces the same stream for the same seed', () => {
    const a = new Rng(12345);
    const b = new Rng(12345);
    const draw = (r: Rng) => Array.from({ length: 50 }, () => r.next());
    expect(draw(a)).toEqual(draw(b));
  });

  it('produces different streams for different seeds', () => {
    const a = Array.from({ length: 20 }, () => new Rng(1).next());
    const b = Array.from({ length: 20 }, () => new Rng(2).next());
    expect(a).not.toEqual(b);
  });

  it('stays in [0, 1)', () => {
    const r = new Rng(7);
    for (let i = 0; i < 5000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  /**
   * int() is inclusive at both ends, and the board indexes columns with it, so
   * an off-by-one here would silently make the last column unreachable.
   */
  it('covers both endpoints of int()', () => {
    const r = new Rng(99);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(r.int(0, 4));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('dailySeed', () => {
  /**
   * Daily mode's entire premise is that everyone flies the same corridor. A
   * local-date seed would give players in different zones different "todays",
   * so these pin the seed to UTC rather than to wherever the machine is.
   */
  it('is the UTC date as YYYYMMDD', () => {
    expect(dailySeed(new Date('2026-08-08T12:00:00Z'))).toBe(20260808);
    expect(dailySeed(new Date('2026-01-01T00:00:00Z'))).toBe(20260101);
  });

  it('agrees across time zones at the same instant', () => {
    // 23:30 in Los Angeles and 16:30 the next day in Auckland are the same
    // moment, and must be the same puzzle.
    expect(dailySeed(new Date('2026-08-08T23:30:00Z'))).toBe(
      dailySeed(new Date('2026-08-09T04:30:00+05:00')),
    );
  });

  it('rolls over exactly at UTC midnight', () => {
    expect(dailySeed(new Date('2026-08-08T23:59:59Z'))).toBe(20260808);
    expect(dailySeed(new Date('2026-08-09T00:00:00Z'))).toBe(20260809);
  });

  it('increases monotonically across a month boundary', () => {
    expect(dailySeed(new Date('2026-08-31T00:00:00Z'))).toBeLessThan(
      dailySeed(new Date('2026-09-01T00:00:00Z')),
    );
  });
});
