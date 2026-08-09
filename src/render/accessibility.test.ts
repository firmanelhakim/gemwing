import { describe, it, expect } from 'vitest';
import { BAND_MARK, BAND_MARK_STRONG } from './palette';

/**
 * Colour is never allowed to be the only channel.
 *
 * The gems got this right from the start: each has a distinct silhouette, so
 * the board stays readable regardless of colour vision. The band markers
 * initially did not: normal and chain targets differed only in hue, and green
 * vs gold is precisely the pair that collapses under deuteranopia.
 *
 * These tests guard the *rule*, not the current palette. A future re-theme is
 * free to change both colours; it is not free to make them the only difference.
 */

/** sRGB channel to linear light. */
function lin(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]: readonly number[]): number {
  return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
}

/**
 * Simulate deuteranopia (no functional M cones), the most common form of
 * colour blindness at roughly 1 in 16 men. sRGB -> LMS, project onto the
 * dichromat plane, and back.
 */
function deuteranope([r, g, b]: readonly number[]): number[] {
  const R = lin(r!);
  const G = lin(g!);
  const B = lin(b!);
  const L = 0.31399 * R + 0.63951 * G + 0.04649 * B;
  const S = 0.01776 * R + 0.10945 * G + 0.87262 * B;
  const M = 0.9513092 * L + 0.04866992 * S;

  const out = [
    5.47221206 * L - 4.6419601 * M + 0.16963708 * S,
    -1.1252419 * L + 2.29317094 * M - 0.1678952 * S,
    0.02980165 * L - 0.19318073 * M + 1.16364789 * S,
  ];
  return out.map((v) => {
    const c = Math.max(0, Math.min(1, v));
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  });
}

function contrast(a: readonly number[], b: readonly number[]): number {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('band marker accessibility', () => {
  it('documents that the two marker colours are NOT distinguishable', () => {
    // This is the finding, asserted so it can't be quietly forgotten. If a
    // re-theme ever makes these separable, this test fails and whoever sees it
    // can decide whether the shape channel is still needed. Until then, the
    // shape channel is doing the work, and the colours are redundant.
    const ratio = contrast(deuteranope(BAND_MARK), deuteranope(BAND_MARK_STRONG));
    expect(ratio).toBeLessThan(3);
  });

  it('keeps both markers legible against the corridor, colour aside', () => {
    // Separating the two from each other is one problem; both must also be
    // visible at all. Checked against the darkest thing behind them.
    const backdrop = [16, 18, 38];
    expect(contrast(BAND_MARK, backdrop)).toBeGreaterThan(3);
    expect(contrast(BAND_MARK_STRONG, backdrop)).toBeGreaterThan(3);
  });

  it('keeps the two markers separable by brightness for the fully colour-blind', () => {
    // Achromatopsia is rare but total: it removes hue entirely. The tab shape
    // carries the distinction there too, but a brightness gap costs nothing
    // and gives a second fallback.
    expect(contrast(BAND_MARK, BAND_MARK_STRONG)).toBeGreaterThan(1.15);
  });
});
