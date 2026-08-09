import { describe, it, expect } from 'vitest';
import { Powers, Power, POWER_OF_GEM } from './powers';
import { Gem } from './board';

describe('power awards', () => {
  it('grants nothing for a group of three', () => {
    const p = new Powers();
    // The common case. If three paid out, powers would fire constantly and
    // stop being a reward for aiming.
    expect(p.award(Gem.Sapphire, 3)).toBeNull();
    expect(p.chrono).toBe(0);
  });

  it('grants a power for a group of four', () => {
    const p = new Powers();
    const e = p.award(Gem.Sapphire, 4);
    expect(e).not.toBeNull();
    expect(e!.power).toBe(Power.Chrono);
    expect(e!.strong).toBe(false);
    expect(p.chrono).toBeGreaterThan(0);
  });

  it('doubles duration for a group of five', () => {
    const four = new Powers();
    four.award(Gem.Sapphire, 4);
    const five = new Powers();
    five.award(Gem.Sapphire, 5);

    expect(five.chrono).toBe(four.chrono * 2);
    expect(five.lastName).toBe(four.lastName);
  });

  it('maps every matchable gem to a distinct power', () => {
    const powers = [Gem.Ruby, Gem.Sapphire, Gem.Emerald, Gem.Topaz, Gem.Amethyst].map(
      (g) => POWER_OF_GEM[g],
    );
    expect(new Set(powers).size).toBe(5);
    expect(powers.includes(Power.None)).toBe(false);
  });

  it('ignores empty cells', () => {
    const p = new Powers();
    expect(p.award(Gem.Empty, 6)).toBeNull();
  });
});

describe('power behaviour', () => {
  it('refreshes timed powers instead of stacking them', () => {
    const p = new Powers();
    p.award(Gem.Sapphire, 4);
    const first = p.chrono;
    p.step(1);
    p.award(Gem.Sapphire, 4);
    // Back to full, not full-plus-remaining. Stacking would let a lucky streak
    // put the game in permanent slow motion.
    expect(p.chrono).toBe(first);
  });

  it('keeps the longer duration when a weak award follows a strong one', () => {
    const p = new Powers();
    p.award(Gem.Sapphire, 5);
    const strong = p.chrono;
    p.award(Gem.Sapphire, 4);
    expect(p.chrono).toBe(strong);
  });

  it('ticks chrono in real time so it cannot extend itself', () => {
    const p = new Powers();
    p.award(Gem.Sapphire, 4);
    const start = p.chrono;
    // step() receives real dt even though the world is running at 0.45x.
    p.step(1);
    expect(p.chrono).toBeCloseTo(start - 1, 5);
  });

  it('slows the world only while chrono is up', () => {
    const p = new Powers();
    expect(p.timeScale()).toBe(1);
    p.award(Gem.Sapphire, 4);
    expect(p.timeScale()).toBeLessThan(1);
    p.step(100);
    expect(p.timeScale()).toBe(1);
  });

  it('never lets a timer go negative', () => {
    const p = new Powers();
    p.award(Gem.Topaz, 4);
    p.step(999);
    expect(p.lodestone).toBe(0);
    expect(p.chrono).toBe(0);
    expect(p.laserFlash).toBe(0);
  });

  it('consumes one shield per crash and caps the stock', () => {
    const p = new Powers();
    for (let i = 0; i < 8; i++) p.award(Gem.Emerald, 4);
    expect(p.shields).toBe(3);

    expect(p.absorb()).toBe(true);
    expect(p.shields).toBe(2);
    p.absorb();
    p.absorb();
    expect(p.absorb()).toBe(false);
  });

  it('raises one-shot flags for exactly one step', () => {
    const p = new Powers();
    p.award(Gem.Ruby, 4);
    p.award(Gem.Amethyst, 4);
    expect(p.laserFired).toBe(true);
    expect(p.novaFired).toBe(true);

    p.step(1 / 120);
    expect(p.laserFired).toBe(false);
    expect(p.novaFired).toBe(false);
    // The laser's visual afterimage outlives the one-shot flag, on purpose.
    expect(p.laserFlash).toBeGreaterThan(0);
  });

  it('resets to a clean slate between runs', () => {
    const p = new Powers();
    p.award(Gem.Sapphire, 5);
    p.award(Gem.Emerald, 4);
    p.award(Gem.Topaz, 4);
    p.reset();

    expect(p.chrono).toBe(0);
    expect(p.lodestone).toBe(0);
    expect(p.shields).toBe(0);
    expect(p.lastName).toBe('');
    expect(p.timeScale()).toBe(1);
  });
});
