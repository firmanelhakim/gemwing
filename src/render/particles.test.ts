import { describe, it, expect } from 'vitest';
import { Particles } from './particles';
import { Rng } from '../core/rng';

const rng = new Rng(9);
const rand = () => rng.next();

describe('particle pool', () => {
  it('allocates once and never grows', () => {
    const p = new Particles();
    const size = p.items.length;

    // Far more than the pool can hold. Growing here would defeat the point:
    // the whole reason for a pool is that bursts happen at the exact moments
    // a GC pause is most visible.
    for (let i = 0; i < 50; i++) p.burst(0, 0, 40, '#fff', rand);

    expect(p.items.length).toBe(size);
    expect(p.activeCount()).toBeLessThanOrEqual(size);
  });

  it('drops particles rather than dropping frames when exhausted', () => {
    const p = new Particles();
    p.burst(0, 0, 1000, '#fff', rand);
    expect(p.activeCount()).toBe(p.items.length);
  });

  it('recycles slots once particles expire', () => {
    const p = new Particles();
    p.burst(0, 0, 30, '#fff', rand);
    expect(p.activeCount()).toBe(30);

    p.step(10);
    expect(p.activeCount()).toBe(0);

    p.burst(0, 0, 30, '#fff', rand);
    expect(p.activeCount()).toBe(30);
  });

  it('spreads a burst in all directions', () => {
    const p = new Particles();
    p.burst(100, 100, 24, '#fff', rand);
    const live = p.items.filter((x) => x.active);

    // A lopsided splat means the angle distribution is broken.
    expect(live.some((x) => x.vx > 0)).toBe(true);
    expect(live.some((x) => x.vx < 0)).toBe(true);
    expect(live.some((x) => x.vy > 0)).toBe(true);
    expect(live.some((x) => x.vy < 0)).toBe(true);
  });

  it('aims a jet along its angle', () => {
    const p = new Particles();
    // Straight right, narrow spread.
    p.jet(0, 0, 20, 0, 0.3, '#fff', rand);
    expect(p.items.filter((x) => x.active).every((x) => x.vx > 0)).toBe(true);
  });

  /**
   * Drag is applied as pow(factor, dt*60). If it were applied per step instead,
   * the same burst would decay at a different rate at a different step size,
   * and the sim step is a number we may well want to change.
   *
   * The bound is loose on purpose. Position is integrated with forward Euler,
   * which does differ between step sizes; what's being pinned here
   * is that the difference stays sub-pixel rather than compounding, which is
   * what a per-step drag factor would do.
   */
  it('decays at the same rate regardless of step size', () => {
    const coarse = new Particles();
    const fine = new Particles();
    const a = new Rng(1);
    const b = new Rng(1);

    coarse.burst(0, 0, 1, '#fff', () => a.next());
    fine.burst(0, 0, 1, '#fff', () => b.next());

    // A full second, so a per-step drag factor would diverge enormously.
    for (let i = 0; i < 60; i++) coarse.step(1 / 60);
    for (let i = 0; i < 480; i++) fine.step(1 / 480);

    const c = coarse.items.find((x) => x.active) ?? coarse.items[0]!;
    const f = fine.items.find((x) => x.active) ?? fine.items[0]!;

    expect(Math.abs(c.vx - f.vx)).toBeLessThan(1);
    expect(Math.abs(c.x - f.x)).toBeLessThan(1);
  });

  it('clears everything between runs', () => {
    const p = new Particles();
    p.burst(0, 0, 40, '#fff', rand);
    p.clear();
    expect(p.activeCount()).toBe(0);
  });

  it('draws nothing but does not throw when empty', () => {
    const p = new Particles();
    const calls: string[] = [];
    const fake = {
      globalAlpha: 1,
      fillStyle: '',
      fillRect: () => calls.push('rect'),
    } as unknown as CanvasRenderingContext2D;

    p.draw(fake);
    expect(calls).toHaveLength(0);
  });
});
