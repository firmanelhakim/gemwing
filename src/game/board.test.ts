import { describe, it, expect } from 'vitest';
import { Board, Gem, MATCHABLE, type GemSource } from './board';
import { Rng } from '../core/rng';

/**
 * Build a board from ASCII art. Row 0 is the top, matching the render order.
 *   . empty   R ruby   B sapphire   G emerald   Y topaz   P amethyst
 */
function make(art: string[]): Board {
  const rows = art.length;
  const cols = art[0]!.length;
  const b = new Board(rows, cols);
  const map: Record<string, Gem> = {
    '.': Gem.Empty,
    R: Gem.Ruby,
    B: Gem.Sapphire,
    G: Gem.Emerald,
    Y: Gem.Topaz,
    P: Gem.Amethyst,
  };
  art.forEach((line, r) => {
    [...line].forEach((ch, c) => b.set(r, c, map[ch]!));
  });
  return b;
}

function render(b: Board): string[] {
  const sym = ['.', 'R', 'B', 'G', 'Y', 'P'];
  const out: string[] = [];
  for (let r = 0; r < b.rows; r++) {
    let line = '';
    for (let c = 0; c < b.cols; c++) line += sym[b.get(r, c)];
    out.push(line);
  }
  return out;
}

/** Refill source that never itself creates a match, isolating the code under test. */
const inert: GemSource = () => Gem.Empty;

function seeded(seed: number, colors = 5): GemSource {
  const rng = new Rng(seed);
  return () => MATCHABLE[rng.int(0, colors - 1)]!;
}

describe('push conveyor', () => {
  it('shifts a column down and ejects the bottom gem', () => {
    const b = make(['R', 'B', 'G', 'Y']);
    const res = b.push(0, Gem.Amethyst, inert);
    expect(res.ejected).toBe(Gem.Topaz);
    expect(render(b)).toEqual(['P', 'R', 'B', 'G']);
  });

  it('leaves other columns untouched', () => {
    const b = make(['RB', 'GY', 'PR', 'BG']);
    b.push(0, Gem.Topaz, inert);
    expect(b.get(0, 1)).toBe(Gem.Sapphire);
    expect(b.get(3, 1)).toBe(Gem.Emerald);
  });

  it('cannot overflow, because occupancy is constant', () => {
    const b = new Board(6, 6);
    b.seed(seeded(1));
    const before = b.fillRatio();
    for (let i = 0; i < 100; i++) {
      b.push(i % 6, MATCHABLE[i % 5]!, seeded(i + 2));
    }
    expect(b.fillRatio()).toBe(before);
    expect(b.fillRatio()).toBe(1);
  });
});

describe('matching', () => {
  it('clears a vertical run of three', () => {
    const b = make(['..', 'R.', 'R.', 'R.']);
    const links = b.resolve(inert);
    expect(links).toHaveLength(1);
    expect(links[0]!.cleared).toHaveLength(3);
  });

  it('clears a horizontal run of four', () => {
    const b = make(['....', '....', '....', 'RRRR']);
    const links = b.resolve(inert);
    expect(links[0]!.cleared).toHaveLength(4);
    expect(links[0]!.largestGroup).toBe(4);
  });

  it('does not match a run of two', () => {
    const b = make(['..', '..', 'R.', 'R.']);
    expect(b.resolve(inert)).toHaveLength(0);
  });

  it('does not match diagonally', () => {
    const b = make(['...', '..R', '.R.', 'R..']);
    expect(b.resolve(inert)).toHaveLength(0);
  });

  it('treats a T junction as one connected group of five', () => {
    // Vertical RRR in column 1 crossing horizontal RRR along row 2. Line
    // scanning reports two groups of 3 and double-counts the pivot; flood
    // fill must report a single group of 5.
    const b = make(['.R..', '.R..', 'RRR.', '....']);
    const links = b.resolve(inert);
    expect(links).toHaveLength(1);
    expect(links[0]!.largestGroup).toBe(5);
    expect(links[0]!.cleared).toHaveLength(5);
  });

  it('treats an L junction as one connected group of five', () => {
    const b = make(['....', 'R...', 'R...', 'RRR.']);
    const links = b.resolve(inert);
    expect(links).toHaveLength(1);
    expect(links[0]!.largestGroup).toBe(5);
  });

  it('reports the largest group and its colour', () => {
    const b = make(['.....', '.....', 'RRRR.', 'BBB..']);
    const links = b.resolve(inert);
    expect(links[0]!.largestGroup).toBe(4);
    expect(links[0]!.largestGroupGem).toBe(Gem.Ruby);
  });
});

describe('cascades', () => {
  it('chains when a collapse creates a new match', () => {
    // Column 0 reads R,R,B,R top-to-bottom, so no vertical match, because the B
    // at row 2 splits the rubies. Row 2's BBB clears, the rubies above fall
    // into the hole, and only THEN do three become contiguous.
    //
    // This fixture matters: a board where both matches are present from the
    // start resolves in a single pass and proves nothing about cascading.
    const b = make(['R...', 'R...', 'BBB.', 'R...']);
    const links = b.resolve(inert);

    expect(links).toHaveLength(2);
    expect(links[0]!.index).toBe(1);
    expect(links[0]!.largestGroupGem).toBe(Gem.Sapphire);
    expect(links[1]!.index).toBe(2);
    expect(links[1]!.cleared).toHaveLength(3);
    expect(links[1]!.largestGroupGem).toBe(Gem.Ruby);
  });

  it('resolves simultaneous matches as a single link, not a chain', () => {
    const b = make(['....', 'R...', 'R...', 'RBBB']);
    const links = b.resolve(inert);
    expect(links).toHaveLength(1);
    expect(links[0]!.cleared).toHaveLength(6);
  });

  it('terminates on a stable board', () => {
    const b = make(['....', '....', '.RB.', 'RBRB']);
    expect(b.resolve(inert)).toHaveLength(0);
  });

  it('terminates even when refill keeps producing matches', () => {
    // A source that returns one colour forever would cascade indefinitely
    // without the pass bound. This must return, not hang.
    const b = new Board(6, 6);
    const monotone: GemSource = () => Gem.Ruby;
    b.restore(new Array(36).fill(Gem.Empty));
    const links = b.resolve(monotone);
    expect(links.length).toBeLessThanOrEqual(64);
  });
});

describe('seeding', () => {
  it('fills the board completely', () => {
    const b = new Board(6, 6);
    b.seed(seeded(42));
    expect(b.fillRatio()).toBe(1);
  });

  it('leaves no pre-made matches for the player to collect for free', () => {
    for (const s of [1, 2, 3, 42, 777]) {
      const b = new Board(6, 6);
      b.seed(seeded(s));
      expect(b.resolve(seeded(s + 1000))).toHaveLength(0);
    }
  });
});

describe('determinism', () => {
  it('resolves identically from an identical snapshot and source', () => {
    const a = new Board(6, 6);
    const b = new Board(6, 6);
    a.seed(seeded(2024));
    b.seed(seeded(2024));
    expect(a.snapshot()).toEqual(b.snapshot());

    a.push(3, Gem.Ruby, seeded(9));
    b.push(3, Gem.Ruby, seeded(9));
    expect(a.snapshot()).toEqual(b.snapshot());
  });
});

/**
 * These are the measurements that drove the conveyor redesign. They are
 * assertions, not console output, so a future tuning change that quietly kills
 * the skill gradient fails the build instead of shipping.
 */
describe('playability envelope', () => {
  function simulate(colors: number, aim: number, drops: number) {
    const rng = new Rng(4242);
    const source: GemSource = () => MATCHABLE[rng.int(0, colors - 1)]!;
    const board = new Board(6, 6);
    board.seed(source);

    let matched = 0;
    let maxChain = 0;

    for (let i = 0; i < drops; i++) {
      const gem = MATCHABLE[rng.int(0, colors - 1)]!;
      let col = rng.int(0, 5);

      if (rng.next() < aim) {
        // Greedy lookahead: try every column, keep the best.
        let bestCol = 0;
        let bestScore = -1;
        for (let c = 0; c < 6; c++) {
          const snap = board.snapshot();
          const r = board.push(c, gem, source);
          const sc = r.links.reduce((a, l) => a + l.cleared.length, 0);
          board.restore(snap);
          if (sc > bestScore) {
            bestScore = sc;
            bestCol = c;
          }
        }
        col = bestCol;
      }

      const res = board.push(col, gem, source);
      if (res.links.length > 0) {
        matched++;
        maxChain = Math.max(maxChain, res.links.length);
      }
    }

    return { matchRate: matched / drops, maxChain };
  }

  it('rewards skill: aiming roughly doubles the match rate', () => {
    const blind = simulate(5, 0, 150);
    const skilled = simulate(5, 0.75, 150);

    // The whole design rests on this gap. If it closes, altitude-aiming is
    // decorative and the fusion has failed.
    expect(skilled.matchRate).toBeGreaterThan(blind.matchRate * 1.5);
  });

  it('matches often enough to feel alive, rarely enough to feel earned', () => {
    const skilled = simulate(5, 0.75, 150);
    expect(skilled.matchRate).toBeGreaterThan(0.35);
    expect(skilled.matchRate).toBeLessThan(0.75);
  });

  it('produces multi-link chains at the top colour count', () => {
    expect(simulate(5, 0.75, 150).maxChain).toBeGreaterThanOrEqual(3);
  });

  it('is easier at low colour counts, so the ramp has somewhere to go', () => {
    expect(simulate(3, 0.5, 150).matchRate).toBeGreaterThan(
      simulate(5, 0.5, 150).matchRate,
    );
  });
});

/**
 * Refill must not cascade on its own.
 *
 * Before the refill guard existed, a random refill gem completing a line was
 * common enough that a single push averaged 2.57 chain links at 3 colours and
 * ran as long as 36 links with no player input at all. Chains are supposed to
 * be the payoff for aiming; chains that arrive by themselves make aiming
 * pointless and, worse, make it look like the aiming worked.
 */
describe('refill discipline', () => {
  function cascadeStats(colors: number, drops: number) {
    const rng = new Rng(99);
    const source: GemSource = () => MATCHABLE[rng.int(0, colors - 1)]!;
    const board = new Board(6, 6);
    board.seed(source);

    let links = 0;
    let maxChain = 0;

    for (let i = 0; i < drops; i++) {
      // Random columns: whatever happens here is the game playing itself.
      const res = board.push(rng.int(0, 5), MATCHABLE[rng.int(0, colors - 1)]!, source);
      links += res.links.length;
      maxChain = Math.max(maxChain, res.links.length);
    }

    return { linksPerDrop: links / drops, maxChain };
  }

  it('does not cascade unprompted at the opening colour count', () => {
    const s = cascadeStats(4, 400);
    expect(s.linksPerDrop).toBeLessThan(0.75);
    expect(s.maxChain).toBeLessThan(8);
  });

  it('does not cascade unprompted at the top colour count', () => {
    expect(cascadeStats(5, 400).linksPerDrop).toBeLessThan(0.4);
  });

  it('still refills every hole', () => {
    // The guard retries a bounded number of times and then places anyway.
    // Giving up and leaving a gap would break the conveyor's core invariant.
    const rng = new Rng(7);
    const source: GemSource = () => MATCHABLE[rng.int(0, 4)]!;
    const board = new Board(6, 6);
    board.seed(source);

    for (let i = 0; i < 200; i++) {
      board.push(rng.int(0, 5), MATCHABLE[rng.int(0, 4)]!, source);
      expect(board.fillRatio()).toBe(1);
    }
  });

  it('leaves a settled board free of matches', () => {
    // If refill left a line standing, resolve() would have cleared it, so a
    // full fill plus no pending links means the guard and resolve agree.
    const rng = new Rng(13);
    const source: GemSource = () => MATCHABLE[rng.int(0, 4)]!;
    const board = new Board(6, 6);
    board.seed(source);

    for (let i = 0; i < 100; i++) {
      board.push(rng.int(0, 5), MATCHABLE[rng.int(0, 4)]!, source);
      expect(board.resolve(source)).toHaveLength(0);
    }
  });
});

/**
 * The reward curve M4 is built on.
 *
 * Powers come from groups of 4+. If a blind player earns them constantly they
 * stop meaning anything; if an expert barely earns them the whole system is
 * decoration. These bounds are what the tier table was chosen against.
 */
describe('power earning rate', () => {
  function powersInRun(colors: number, aim: number, seed: number) {
    // 45 drops is roughly one 60-second run at the current gem spacing.
    const rng = new Rng(seed);
    const source: GemSource = () => MATCHABLE[rng.int(0, colors - 1)]!;
    const board = new Board(6, 6);
    board.seed(source);

    let awards = 0;

    for (let i = 0; i < 45; i++) {
      const gem = MATCHABLE[rng.int(0, colors - 1)]!;
      let col = rng.int(0, 5);

      if (rng.next() < aim) {
        let bestCol = 0;
        let bestScore = -1;
        for (let c = 0; c < 6; c++) {
          const snap = board.snapshot();
          const r = board.push(c, gem, source);
          const sc = r.links.reduce((a, l) => a + l.cleared.length, 0);
          board.restore(snap);
          if (sc > bestScore) {
            bestScore = sc;
            bestCol = c;
          }
        }
        col = bestCol;
      }

      for (const link of board.push(col, gem, source).links) {
        if (link.largestGroup >= 4) awards++;
      }
    }

    return awards;
  }

  /**
   * Averaged over many seeds. A single 45-drop run varies by several powers
   * either way, which is far too noisy to assert a ratio against. An earlier
   * version of this test failed on 4-versus-3 while the true rates were 5.4
   * and 1.5.
   */
  function powersPerRun(colors: number, aim: number): number {
    const runs = 60;
    let total = 0;
    for (let s = 0; s < runs; s++) total += powersInRun(colors, aim, s * 7919 + 1);
    return total / runs;
  }

  it('keeps powers scarce for a player who is not aiming', () => {
    // The opening tier. A blind player should see a power occasionally, not
    // as a matter of course. Otherwise the first thirty seconds teach that
    // aiming is unnecessary, which is the wrong lesson at the wrong time.
    expect(powersPerRun(4, 0)).toBeLessThan(6);
    expect(powersPerRun(5, 0)).toBeLessThan(3);
  });

  it('pays an aiming player several powers a run', () => {
    expect(powersPerRun(4, 0.95)).toBeGreaterThan(8);
    expect(powersPerRun(5, 0.95)).toBeGreaterThan(3);
  });

  it('makes aiming worth at least double', () => {
    expect(powersPerRun(5, 0.95)).toBeGreaterThan(powersPerRun(5, 0) * 2);
    expect(powersPerRun(4, 0.95)).toBeGreaterThan(powersPerRun(4, 0) * 2);
  });
});
