import { describe, it, expect } from 'vitest';
import { scoreLinks, Popups } from './score';
import { Board, Gem, MATCHABLE, type GemSource, type ChainLink } from './board';
import { Rng } from '../core/rng';

function link(index: number, count: number): ChainLink {
  return {
    index,
    cleared: Array.from({ length: count }, (_, i) => ({ row: 0, col: i })),
    counts: new Map([[Gem.Ruby, count]]),
    largestGroup: count,
    largestGroupGem: Gem.Ruby,
  };
}

describe('scoring', () => {
  it('scores nothing for an empty resolution', () => {
    expect(scoreLinks([]).points).toBe(0);
  });

  it('pays more per gem for later links in a chain', () => {
    const single = scoreLinks([link(1, 3)]).points;
    const second = scoreLinks([link(1, 3), link(2, 3)]).points;
    // The second link alone is worth double the first, before the chain bonus.
    expect(second).toBeGreaterThan(single * 3);
  });

  /**
   * The claim the gold CHAIN markers make. If a chain weren't worth
   * dramatically more than the same gems cleared separately, diverting to
   * reach one would be a bad trade and the hint would be lying.
   */
  it('makes a chain far more valuable than the same gems cleared apart', () => {
    const chained = scoreLinks([link(1, 3), link(2, 3), link(3, 3)]).points;
    const apart = scoreLinks([link(1, 3)]).points * 3;
    expect(chained).toBeGreaterThan(apart * 3);
  });

  it('reports the chain length for the popup styling', () => {
    expect(scoreLinks([link(1, 3), link(2, 4)]).chain).toBe(2);
  });

  it('scales with group size within a link', () => {
    expect(scoreLinks([link(1, 6)]).points).toBe(scoreLinks([link(1, 3)]).points * 2);
  });

  /**
   * Sanity bound on the real game rather than synthetic links: a minute of
   * blind play should not produce an absurd score. If it does, the board is
   * paying out too freely and flying stops mattering.
   */
  it('stays in a sane range over a simulated run', () => {
    const rng = new Rng(4242);
    const src: GemSource = () => MATCHABLE[rng.int(0, 4)]!;
    const b = new Board(6, 6);
    b.seed(src);

    let total = 0;
    // Roughly one gem per second of a 60s run.
    for (let i = 0; i < 60; i++) {
      total += scoreLinks(b.push(rng.int(0, 5), MATCHABLE[rng.int(0, 4)]!, src).links).points;
    }

    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThan(60_000);
  });
});

describe('popups', () => {
  it('recycles expired slots instead of growing without bound', () => {
    const p = new Popups();
    for (let i = 0; i < 5; i++) p.spawn(0, 0, '+1');
    expect(p.items.length).toBe(5);

    p.step(10);
    for (let i = 0; i < 5; i++) p.spawn(0, 0, '+1');
    expect(p.items.length).toBe(5);
  });

  it('expires popups and drifts them upward', () => {
    const p = new Popups();
    p.spawn(10, 100, '+3');
    p.step(0.2);
    expect(p.items[0]!.y).toBeLessThan(100);
    expect(p.items[0]!.active).toBe(true);

    p.step(2);
    expect(p.items[0]!.active).toBe(false);
  });

  it('clears everything on reset', () => {
    const p = new Popups();
    p.spawn(0, 0, 'x');
    p.clear();
    expect(p.items.every((i) => !i.active)).toBe(true);
  });
});
