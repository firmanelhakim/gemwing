import { describe, it, expect } from 'vitest';
import { Board, Gem, MATCHABLE, type GemSource } from './board';
import { previewColumns, bestColumn, worthShowing, MARKER_MIN_CLEARS } from './preview';
import { Rng } from '../core/rng';

const inert: GemSource = () => Gem.Empty;
const inertFactory = () => inert;

function make(art: string[]): Board {
  const b = new Board(art.length, art[0]!.length);
  const map: Record<string, Gem> = {
    '.': Gem.Empty,
    R: Gem.Ruby,
    B: Gem.Sapphire,
    G: Gem.Emerald,
    Y: Gem.Topaz,
    P: Gem.Amethyst,
  };
  art.forEach((line, r) => [...line].forEach((ch, c) => b.set(r, c, map[ch]!)));
  return b;
}

describe('preview correctness', () => {
  it('leaves the board completely untouched', () => {
    const b = new Board(6, 6);
    const rng = new Rng(5);
    const src: GemSource = () => MATCHABLE[rng.int(0, 4)]!;
    b.seed(src);
    const before = b.snapshot();

    previewColumns(b, Gem.Ruby, inertFactory);

    expect(b.snapshot()).toEqual(before);
  });

  /**
   * Fixtures here must be FULL boards, and were found by brute-force search
   * rather than hand-authored. The conveyor shifts an entire column down on
   * every push, so intuition built on stacking match-3 games produces fixtures
   * that behave nothing like the live game: gems separate and get ejected
   * instead of piling up.
   */
  it('identifies the single column that scores', () => {
    // Verified: pushing Ruby scores only in column 0, clearing 3.
    const b = make(['RYYG', 'GRRG', 'GRRB', 'YYBY']);
    const p = previewColumns(b, Gem.Ruby, inertFactory);

    expect(p[0]!.clears).toBe(3);
    expect(bestColumn(p)).toBe(0);
  });

  it('reports zero for columns that do not score', () => {
    const b = make(['RYYG', 'GRRG', 'GRRB', 'YYBY']);
    const p = previewColumns(b, Gem.Ruby, inertFactory);

    expect(p[1]!.clears).toBe(0);
    expect(p[2]!.clears).toBe(0);
    expect(p[3]!.clears).toBe(0);
  });

  it('finds a larger clear in the right column', () => {
    // Verified: pushing Ruby scores only in column 2, clearing 6.
    const b = make(['BRBG', 'RYGR', 'GBBR', 'BBRG']);
    const p = previewColumns(b, Gem.Ruby, inertFactory);

    expect(p[2]!.clears).toBe(6);
    expect(bestColumn(p)).toBe(2);
  });

  it('returns -1 when no column scores', () => {
    // Verified: pushing Ruby scores nowhere on this board.
    const b = make(['RGGY', 'YBRR', 'YGBR', 'GRYB']);
    const p = previewColumns(b, Gem.Ruby, inertFactory);

    expect(p.every((x) => x.clears === 0)).toBe(true);
    expect(bestColumn(p)).toBe(-1);
  });

  /**
   * The claim the whole feature rests on: what the preview promises is what
   * the player actually gets. A hint that lies is worse than no hint.
   */
  it('predicts exactly what a real push produces', () => {
    const rng = new Rng(777);
    const colors = 5;
    const board = new Board(6, 6);
    const realSource: GemSource = () => MATCHABLE[rng.int(0, colors - 1)]!;
    board.seed(realSource);

    // Deterministic replay, identical for preview and for the real push.
    const fixed = () => {
      const local = new Rng(0x9e3779b9);
      return (): Gem => MATCHABLE[local.int(0, colors - 1)]!;
    };

    for (let trial = 0; trial < 40; trial++) {
      const gem = MATCHABLE[rng.int(0, colors - 1)]!;
      const p = previewColumns(board, gem, fixed);

      for (let c = 0; c < 6; c++) {
        const snap = board.snapshot();
        const res = board.push(c, gem, fixed());
        const actual = res.links.reduce((a, l) => a + l.cleared.length, 0);
        board.restore(snap);

        expect(actual).toBe(p[c]!.clears);
        expect(res.links.length).toBe(p[c]!.chain);
      }

      board.push(rng.int(0, 5), gem, realSource);
    }
  });
});

/**
 * Bounds the feature. Too few scoring columns and the hint is useless; too
 * many and every band glows, which is the same as none glowing.
 *
 * Shared by both density suites so the thresholded and unthresholded numbers
 * are measured the same way and can be compared directly.
 */
function survey(colors: number, samples: number) {
  const rng = new Rng(31337);
  const src: GemSource = () => MATCHABLE[rng.int(0, colors - 1)]!;
  const b = new Board(6, 6);
  b.seed(src);

  let withAny = 0;
  let totalScoring = 0;

  for (let i = 0; i < samples; i++) {
    const gem = MATCHABLE[rng.int(0, colors - 1)]!;
    const p = previewColumns(b, gem, () => src);
    const scoring = p.filter((x) => x.clears > 0).length;
    if (scoring > 0) withAny++;
    totalScoring += scoring;
    b.push(rng.int(0, 5), gem, src);
  }

  return {
    anyRate: withAny / samples,
    avgScoringCols: totalScoring / samples,
  };
}

describe('preview usefulness', () => {

  it('usually has at least one scoring column, so the hint is rarely blank', () => {
    expect(survey(5, 200).anyRate).toBeGreaterThan(0.6);
  });

  it('does not light up most of the board, which would be noise', () => {
    // At 5 colours roughly 1-3 of 6 columns should score. If nearly all of
    // them do, the highlight carries no information.
    expect(survey(5, 200).avgScoringCols).toBeLessThan(3.5);
  });
});

/**
 * Corridor marker density.
 *
 * These numbers came out of a playtest, not a hunch. The report was that the
 * band targets felt like following an arrow rather than making a decision,
 * because dodging pipes consumes all available attention. Measuring the
 * unthresholded markers explained why: at 4 colours 2.26 of 6 bands lit per
 * gem, 94% of gems had a marker, and 52% of those markers were bare 3-clears.
 *
 * A cue that frequent is wallpaper, and the rational response to wallpaper is
 * to fly at the nearest patch, which is precisely what was reported.
 *
 * The bounds below are the envelope that makes a marker an event. They're
 * asserted rather than printed so a later tuning change (a colour count, a
 * board size, the refill guard) can't quietly flood the corridor again.
 */
describe('corridor marker density', () => {
  function markerSurvey(colors: number, drops: number, seed: number) {
    const rng = new Rng(seed);
    const b = new Board(6, 6);
    const src: GemSource = () => MATCHABLE[rng.int(0, colors - 1)]!;
    b.seed(src);

    let shownTotal = 0;
    let gemsWithMarker = 0;

    for (let i = 0; i < drops; i++) {
      const gem = MATCHABLE[rng.int(0, colors - 1)]!;
      const pv = previewColumns(b, gem, () => src);
      const shown = pv.filter(worthShowing).length;
      shownTotal += shown;
      if (shown > 0) gemsWithMarker++;
      b.push(rng.int(0, 5), gem, src);
    }

    return { perGem: shownTotal / drops, anyRate: gemsWithMarker / drops };
  }

  /** Averaged over seeds: a single 45-drop run is far too noisy to assert on. */
  function averaged(colors: number) {
    let perGem = 0;
    let anyRate = 0;
    const seeds = 40;
    for (let s = 0; s < seeds; s++) {
      const r = markerSurvey(colors, 45, 3000 + s);
      perGem += r.perGem;
      anyRate += r.anyRate;
    }
    return { perGem: perGem / seeds, anyRate: anyRate / seeds };
  }

  it('shows about one target at a time, not a third of the screen', () => {
    // Measured 1.05 at 4 colours with the threshold, 2.23 without it.
    expect(averaged(4).perGem).toBeLessThan(1.4);
    expect(averaged(5).perGem).toBeLessThan(1.0);
  });

  it('still marks something often enough to matter', () => {
    // A threshold that silenced the corridor would trade wallpaper for a
    // different failure: no visible reason to ever change altitude.
    expect(averaged(4).anyRate).toBeGreaterThan(0.5);
    expect(averaged(5).anyRate).toBeGreaterThan(0.3);
  });

  it('is meaningfully quieter than showing every scoring column', () => {
    // The whole point. If a future change makes the threshold a no-op, this
    // fails rather than silently restoring the wallpaper.
    const unthresholded = survey(4, 400).avgScoringCols;
    expect(averaged(4).perGem).toBeLessThan(unthresholded * 0.6);
  });

  it('never hides a chain, however small the clear', () => {
    // Chains are the game's whole payoff, so they're exempt from the size
    // floor: a 3-clear that cascades is worth more than a flat 6.
    expect(worthShowing({ clears: 3, chain: 2 })).toBe(true);
    expect(worthShowing({ clears: 3, chain: 1 })).toBe(false);
  });

  it('shows every clear at or above the floor', () => {
    expect(worthShowing({ clears: MARKER_MIN_CLEARS, chain: 1 })).toBe(true);
    expect(worthShowing({ clears: MARKER_MIN_CLEARS - 1, chain: 1 })).toBe(false);
    expect(worthShowing({ clears: 0, chain: 0 })).toBe(false);
  });
});
