import { describe, it, expect } from 'vitest';
import { HitStop, chainPinch } from './hitstop';

describe('hit-stop', () => {
  it('does nothing when idle', () => {
    expect(new HitStop().scale()).toBe(1);
    expect(new HitStop().active()).toBe(false);
  });

  it('slows time while active', () => {
    const h = new HitStop();
    h.hit(0.2);
    expect(h.scale()).toBeLessThan(0.5);
    expect(h.active()).toBe(true);
  });

  it('eases back to full speed instead of snapping', () => {
    const h = new HitStop();
    h.hit(0.2);
    const start = h.scale();
    h.step(0.1);
    const mid = h.scale();

    // A hard resume reads as a dropped frame, which is what this exists to
    // avoid, so the scale has to climb through intermediate values.
    expect(mid).toBeGreaterThan(start);
    expect(mid).toBeLessThan(1);
  });

  it('returns to normal exactly when it expires', () => {
    const h = new HitStop();
    h.hit(0.2);
    h.step(0.25);
    expect(h.scale()).toBe(1);
    expect(h.active()).toBe(false);
  });

  /**
   * Cascades fire several events in quick succession. If pinches summed, a
   * big chain would stall the game outright. The effect is meant to be felt,
   * not noticed.
   */
  it('takes the longest request rather than summing', () => {
    const h = new HitStop();
    h.hit(0.1);
    h.hit(0.3);
    h.hit(0.05);
    h.step(0.2);
    expect(h.active()).toBe(true);

    h.step(0.15);
    expect(h.active()).toBe(false);
  });

  it('does not let a short request cut a long one short', () => {
    const h = new HitStop();
    h.hit(0.3);
    h.hit(0.02);
    h.step(0.1);
    expect(h.active()).toBe(true);
  });

  it('clears between runs', () => {
    const h = new HitStop();
    h.hit(0.3);
    h.clear();
    expect(h.scale()).toBe(1);
  });
});

describe('chain pinch duration', () => {
  it('ignores ordinary single matches', () => {
    // Most pushes that score produce exactly one link. Pinching on those would
    // make the whole game feel like it was stuttering.
    expect(chainPinch(0)).toBe(0);
    expect(chainPinch(1)).toBe(0);
  });

  it('grows with chain length', () => {
    expect(chainPinch(3)).toBeGreaterThan(chainPinch(2));
    expect(chainPinch(5)).toBeGreaterThan(chainPinch(3));
  });

  it('caps, so a huge chain cannot stall the run', () => {
    expect(chainPinch(50)).toBeLessThanOrEqual(0.34);
  });
});
