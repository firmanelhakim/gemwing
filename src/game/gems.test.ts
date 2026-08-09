import { describe, it, expect } from 'vitest';
import { GemField, PICKUP_R, PICKUP_RY, bandOf, GEM_R } from './gems';
import { Rng } from '../core/rng';
import { Gem } from './board';
import { BAND_H, BIRD_X, CORRIDOR_Y, TIERS, BAND_COUNT } from './config';

/** Drop a single gem at a known spot, with everything else out of the way. */
function fieldWith(x: number, y: number): GemField {
  const f = new GemField(new Rng(1));
  f.free.push({ x, y, gem: Gem.Ruby, bob: 0, active: true });
  return f;
}

describe('gem pickup shape', () => {
  it('collects a gem the bird touches', () => {
    const f = fieldWith(BIRD_X, 300);
    expect(f.collect(300).length).toBe(1);
  });

  it('reaches further vertically than horizontally', () => {
    // The asymmetry is the point: vertical reach buys the column choice,
    // horizontal reach only makes pickups look loose.
    expect(PICKUP_RY).toBeGreaterThan(PICKUP_R);

    // A gem PICKUP_R + 8 px directly above is in range...
    expect(fieldWith(BIRD_X, 300 - (PICKUP_R + 8)).collect(300).length).toBe(1);
    // ...but the same offset horizontally is not.
    expect(fieldWith(BIRD_X + PICKUP_R + 8, 300).collect(300).length).toBe(0);
  });

  it('does not collect gems the bird visibly flew past', () => {
    // Horizontal reach stays at contact distance. GEM_R + BIRD_R is the point
    // the shapes actually touch; anything beyond it plus the slack must miss.
    const justBeyond = PICKUP_R + 2;
    expect(fieldWith(BIRD_X + justBeyond, 300).collect(300).length).toBe(0);
  });

  it('stops at the vertical limit rather than reaching forever', () => {
    expect(fieldWith(BIRD_X, 300 - (PICKUP_RY - 2)).collect(300).length).toBe(1);
    expect(fieldWith(BIRD_X, 300 - (PICKUP_RY + 2)).collect(300).length).toBe(0);
  });

  it('is an ellipse, not a bounding box', () => {
    // At the far corner of the box both axes are near their limit, so the
    // gem must be out, otherwise a diagonal near-miss reads as a hit.
    const f = fieldWith(BIRD_X + PICKUP_R * 0.9, 300 - PICKUP_RY * 0.9);
    expect(f.collect(300).length).toBe(0);
  });

  it('picks the column from the bird band, not the gem band', () => {
    // The whole premise. The gem is two bands below the bird but still in
    // reach; the column must follow the bird.
    const birdY = CORRIDOR_Y + BAND_H * 0.5;
    const gemY = birdY + PICKUP_RY - 4;
    const f = fieldWith(BIRD_X, gemY);
    const launched = f.collect(birdY);

    expect(launched.length).toBe(1);
    expect(launched[0]!.col).toBe(bandOf(birdY));
    expect(bandOf(gemY)).not.toBe(bandOf(birdY));
  });
});

/**
 * The reachability envelope.
 *
 * These bounds came out of a playtest report: band targets read as "follow the
 * arrow" rather than as a decision. Thresholding the markers made them rarer,
 * but the deeper cause was that the choice usually didn't exist: a 56px pickup
 * window against a 78px band sat inside a single band on two gems in three.
 *
 * Asserted rather than commented so a later tuning pass (a band count, a
 * corridor height, a "let's make pickups feel tighter") fails the build
 * instead of quietly making the premise false again.
 */
describe('altitude actually picks the column', () => {
  /** A band only counts as an option if enough of it is flyable to aim at. */
  const USABLE = 14;

  function usableBands(gemY: number, lo: number, hi: number): number {
    const wLo = Math.max(gemY - PICKUP_RY, lo);
    const wHi = Math.min(gemY + PICKUP_RY, hi);
    let n = 0;
    for (let b = 0; b < BAND_COUNT; b++) {
      const bLo = CORRIDOR_Y + b * BAND_H;
      const overlap = Math.min(wHi, bLo + BAND_H) - Math.max(wLo, bLo);
      if (overlap >= USABLE) n++;
    }
    return n;
  }

  it('offers a real choice for most gems in open air', () => {
    // Unconstrained by pipes, how often does the player get a decision?
    //
    // 100% is geometrically impossible, and it's worth recording why rather
    // than discovering it again later. A gem dead-centre in a band needs
    // BAND_H/2 + USABLE = 53px of reach before a neighbour becomes aimable,
    // but the escape lane below caps reach at 130/2 - 14 = 51px. The two
    // constraints cross, so a band-centred gem is always a single-band gem.
    //
    // That's the acceptable end of the trade: a gem sitting in the middle of a
    // band unambiguously belongs to that band, which is the case where having
    // no choice is least surprising. The failure this bound exists to catch is
    // the opposite one: reach so short that gems near band EDGES also offer
    // nothing, which is what shipped at 28 (32.6% measured).
    const top = CORRIDOR_Y + GEM_R + 10;
    const bottom = CORRIDOR_Y + BAND_H * BAND_COUNT - GEM_R - 10;
    let choice = 0;
    let total = 0;
    for (let y = top; y <= bottom; y += 1) {
      total++;
      if (usableBands(y, CORRIDOR_Y, CORRIDOR_Y + BAND_H * BAND_COUNT) >= 2) choice++;
    }
    expect(choice / total).toBeGreaterThan(0.65);
  });

  it('gives every gem a choice unless it sits near a band centre', () => {
    // The precise claim the bound above is a proxy for. Anywhere outside the
    // middle quarter of a band, the player must have somewhere else to go.
    const top = CORRIDOR_Y + GEM_R + 10;
    const bottom = CORRIDOR_Y + BAND_H * BAND_COUNT - GEM_R - 10;
    for (let y = top; y <= bottom; y += 1) {
      const band = Math.floor((y - CORRIDOR_Y) / BAND_H);
      const centre = CORRIDOR_Y + band * BAND_H + BAND_H / 2;
      if (Math.abs(y - centre) <= BAND_H / 4) continue;
      expect(usableBands(y, CORRIDOR_Y, CORRIDOR_Y + BAND_H * BAND_COUNT)).toBeGreaterThanOrEqual(2);
    }
  });

  it('leaves an escape lane even in the tightest gap the game ships', () => {
    // Declining a gem has to stay possible. If the pickup window fills a gap,
    // a wrong-colour gem becomes mandatory and the board takes damage the
    // player could see coming but not avoid.
    const tightest = TIERS.reduce((a, t) => Math.min(a, t.gap), Infinity);
    const escape = tightest / 2 - PICKUP_RY;
    expect(escape).toBeGreaterThanOrEqual(USABLE);
  });

  it('keeps vertical reach under a full band, so reach never spans everything', () => {
    // The window may straddle bands; it must not swallow one whole plus its
    // neighbours, which would make altitude meaningless in the other
    // direction, since every band reachable is the same as no choice at all.
    expect(PICKUP_RY * 2).toBeLessThan(BAND_H * 3);
  });
});
