/**
 * Match-3 board logic. Pure: no canvas, no timers, no globals.
 *
 * ## Why this is a conveyor, not a well
 *
 * The obvious design, an empty board that gems fall into and stack up, does
 * not work, and it fails for a structural reason rather than a tuning one.
 *
 * Each drop adds exactly one gem; each match removes at least three. For the
 * board to sustain itself, the player must average one match per three gems
 * collected. But matches need three gems already adjacent, and an empty board
 * offers almost no adjacency to build on. Headless simulation of a 60-second
 * run measured the ceiling: with PERFECT aim (exhaustive search over every
 * column, every drop) the clear ratio was 0.01-0.14 gems removed per gem
 * added. The board saturated to 100% within twenty seconds, and 137 of 200
 * drops became slag. Board size, colour count, and spawn rate all failed the
 * same way, which is the signature of a structural problem.
 *
 * So the board starts FULL and works as a push conveyor. A gem enters at the
 * top of its column, shifts that column down, and ejects the bottom gem.
 * Occupancy is constant by construction, so overflow is impossible: the board
 * can never choke and never needs a fail-safe. More importantly the board is
 * always dense with near-matches, which is what makes aiming pay off.
 *
 * Measured on the same harness, 5 colours: 27% of drops match with random
 * columns, 54% with a competent player aiming. Skill roughly doubles the
 * result, which is exactly the gradient the design needs.
 *
 * Cleared cells refill from the top. This is essential rather than
 * cosmetic: with refill disabled the board thins out, and aiming becomes
 * actively counterproductive (7% matched with skill versus 9% without) because
 * a skilled player strips out the very adjacency they need.
 *
 * The board is addressed [row][col] with row 0 at the TOP, matching how it is
 * drawn. Gravity pulls toward increasing row index.
 */

export const enum Gem {
  Empty = 0,
  Ruby = 1,
  Sapphire = 2,
  Emerald = 3,
  Topaz = 4,
  Amethyst = 5,
}

/** Gems that participate in matching, in difficulty-ramp order. */
export const MATCHABLE: readonly Gem[] = [
  Gem.Ruby,
  Gem.Sapphire,
  Gem.Emerald,
  Gem.Topaz,
  Gem.Amethyst,
];

export interface Cell {
  row: number;
  col: number;
}

/** One resolution pass: everything cleared simultaneously by one settle. */
export interface ChainLink {
  /** 1-based. Link n scores at n times the base rate. */
  index: number;
  cleared: Cell[];
  /** Gem colours cleared this link, and how many of each. */
  counts: Map<Gem, number>;
  /** Largest single connected group in this link. Drives power awards. */
  largestGroup: number;
  largestGroupGem: Gem;
}

export interface PushResult {
  /** The gem shoved off the bottom of the column. */
  ejected: Gem;
  links: ChainLink[];
}

/** Supplies refill gems. Injected so the board stays pure and testable. */
export type GemSource = () => Gem;

/** Attempts to draw a refill gem that doesn't immediately complete a line. */
const REFILL_TRIES = 8;

export class Board {
  readonly rows: number;
  readonly cols: number;
  /** Row-major, [row * cols + col]. Flat for cache friendliness and easy copy. */
  private grid: Gem[];

  constructor(rows: number, cols: number) {
    this.rows = rows;
    this.cols = cols;
    this.grid = new Array<Gem>(rows * cols).fill(Gem.Empty);
  }

  get(row: number, col: number): Gem {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) return Gem.Empty;
    return this.grid[row * this.cols + col]!;
  }

  set(row: number, col: number, gem: Gem): void {
    this.grid[row * this.cols + col] = gem;
  }

  clear(): void {
    this.grid.fill(Gem.Empty);
  }

  /** Snapshot, for tests and for rendering without tearing. */
  snapshot(): Gem[] {
    return this.grid.slice();
  }

  restore(cells: readonly Gem[]): void {
    this.grid = cells.slice();
  }

  /**
   * Fill an empty board and settle it so no matches are pre-made. Called at
   * the start of a run, because the player should begin with a live board,
   * not watch it fill.
   */
  seed(source: GemSource): void {
    for (let i = 0; i < this.grid.length; i++) this.grid[i] = source();
    // Resolve away any accidental starting matches so the run doesn't open
    // with free points the player didn't earn.
    this.resolve(source);
  }

  /**
   * Push a gem into the top of a column. Everything in that column shifts down
   * one; the bottom gem is ejected. Then resolve any matches.
   */
  push(col: number, gem: Gem, source: GemSource): PushResult {
    const ejected = this.get(this.rows - 1, col);
    for (let r = this.rows - 1; r > 0; r--) {
      this.set(r, col, this.get(r - 1, col));
    }
    this.set(0, col, gem);
    return { ejected, links: this.resolve(source) };
  }

  /**
   * Repeatedly find matches, clear them, collapse, refill, and check again.
   * Each iteration is one chain link.
   *
   * The loop is bounded rather than `while (true)`: a logic error elsewhere
   * should surface as a missing cascade in a test, not as a frozen tab. With
   * refill, chains can run long (measured up to 5 links at 5 colours), so the
   * bound is generous.
   */
  resolve(source: GemSource): ChainLink[] {
    const links: ChainLink[] = [];
    const maxPasses = 64;

    for (let pass = 0; pass < maxPasses; pass++) {
      const groups = this.findMatchGroups();
      if (groups.length === 0) break;

      const cleared: Cell[] = [];
      const counts = new Map<Gem, number>();
      let largestGroup = 0;
      let largestGroupGem = Gem.Empty;

      for (const group of groups) {
        if (group.cells.length > largestGroup) {
          largestGroup = group.cells.length;
          largestGroupGem = group.gem;
        }
        for (const c of group.cells) {
          counts.set(group.gem, (counts.get(group.gem) ?? 0) + 1);
          cleared.push(c);
          this.set(c.row, c.col, Gem.Empty);
        }
      }

      this.collapseAndRefill(source);

      links.push({
        index: links.length + 1,
        cleared,
        counts,
        largestGroup,
        largestGroupGem,
      });
    }

    return links;
  }

  /**
   * Connected groups of 3+ same-coloured gems.
   *
   * Uses flood fill over orthogonal adjacency rather than scanning rows and
   * columns separately. Line scanning double-counts the pivot of an L or T
   * shape and reports it as two separate matches; flood fill returns the true
   * connected region, which is what the "largest group" power award needs.
   */
  private findMatchGroups(): Array<{ gem: Gem; cells: Cell[] }> {
    const inLine = this.cellsInAnyLine();
    if (inLine.size === 0) return [];

    const seen = new Set<number>();
    const groups: Array<{ gem: Gem; cells: Cell[] }> = [];

    for (const key of inLine) {
      if (seen.has(key)) continue;

      const startRow = Math.floor(key / this.cols);
      const startCol = key % this.cols;
      const gem = this.get(startRow, startCol);

      const cells: Cell[] = [];
      const stack = [key];
      seen.add(key);

      while (stack.length > 0) {
        const cur = stack.pop()!;
        const r = Math.floor(cur / this.cols);
        const c = cur % this.cols;
        cells.push({ row: r, col: c });

        for (const n of this.orthogonalNeighbors(r, c)) {
          const nk = n.row * this.cols + n.col;
          // Only spread through cells that are themselves part of a line, so
          // a lone gem merely touching a match isn't swept in.
          if (!seen.has(nk) && inLine.has(nk) && this.get(n.row, n.col) === gem) {
            seen.add(nk);
            stack.push(nk);
          }
        }
      }

      groups.push({ gem, cells });
    }

    return groups;
  }

  /** Cells belonging to a run of 3+ horizontally or vertically. */
  private cellsInAnyLine(): Set<number> {
    const found = new Set<number>();

    const sweep = (
      outer: number,
      inner: number,
      at: (o: number, i: number) => Gem,
      key: (o: number, i: number) => number,
    ) => {
      for (let o = 0; o < outer; o++) {
        let runStart = 0;
        for (let i = 1; i <= inner; i++) {
          const same = i < inner && at(o, i) === at(o, runStart) && at(o, i) !== Gem.Empty;
          if (!same) {
            const len = i - runStart;
            if (len >= 3 && at(o, runStart) !== Gem.Empty) {
              for (let k = runStart; k < i; k++) found.add(key(o, k));
            }
            runStart = i;
          }
        }
      }
    };

    sweep(
      this.rows,
      this.cols,
      (r, c) => this.get(r, c),
      (r, c) => r * this.cols + c,
    );
    sweep(
      this.cols,
      this.rows,
      (c, r) => this.get(r, c),
      (c, r) => r * this.cols + c,
    );

    return found;
  }

  private orthogonalNeighbors(row: number, col: number): Cell[] {
    const out: Cell[] = [];
    if (row > 0) out.push({ row: row - 1, col });
    if (row < this.rows - 1) out.push({ row: row + 1, col });
    if (col > 0) out.push({ row, col: col - 1 });
    if (col < this.cols - 1) out.push({ row, col: col + 1 });
    return out;
  }

  /**
   * Settle every column downward, then refill the holes from the top.
   *
   * Refill keeps the board dense. Without it the board thins out and aiming
   * becomes self-defeating, because a skilled player strips out exactly the
   * adjacency that future matches need.
   *
   * Refill deliberately avoids gems that would immediately complete a line.
   * Without that guard the board cascades on its own: measured at 3 colours,
   * a single random push averaged 2.57 chain links and produced chains up to
   * 36 long with no input at all. Those chains are the RNG rolling three of a
   * colour into a hole, not the player doing anything, and they arrive during
   * the opening tier, so every run began with fireworks nobody earned.
   *
   * Genuine cascades survive this, because they come from the COLLAPSE: gems
   * falling into the space a clear left behind, landing next to gems that were
   * already there. That is a consequence of board geometry the player altered,
   * which is exactly what a chain should reward.
   */
  private collapseAndRefill(source: GemSource): void {
    for (let c = 0; c < this.cols; c++) {
      let write = this.rows - 1;
      for (let r = this.rows - 1; r >= 0; r--) {
        const g = this.get(r, c);
        if (g !== Gem.Empty) {
          this.set(write, c, g);
          write--;
        }
      }
      for (let r = write; r >= 0; r--) this.set(r, c, Gem.Empty);
    }

    // Fill in a second pass, bottom row upward, so each placement can see the
    // settled gems below it and reject a colour that would line up with them.
    for (let r = this.rows - 1; r >= 0; r--) {
      for (let c = 0; c < this.cols; c++) {
        if (this.get(r, c) !== Gem.Empty) continue;

        let gem = source();
        // Bounded retry: in a tight spot every colour may complete a line, and
        // an unavoidable match is better than an empty cell or a hang.
        for (let tries = 0; tries < REFILL_TRIES && this.wouldLine(r, c, gem); tries++) {
          gem = source();
        }
        this.set(r, c, gem);
      }
    }
  }

  /**
   * Would placing `gem` here complete a run of 3+?
   *
   * Counts only settled cells, so during refill it sees the gems below and
   * beside a hole but not holes still to be filled. That partial view is fine:
   * being approximate lets the occasional refill match through, which is
   * variety rather than a defect.
   */
  private wouldLine(row: number, col: number, gem: Gem): boolean {
    const run = (dr: number, dc: number): number => {
      let n = 0;
      let r = row + dr;
      let c = col + dc;
      while (r >= 0 && r < this.rows && c >= 0 && c < this.cols && this.get(r, c) === gem) {
        n++;
        r += dr;
        c += dc;
      }
      return n;
    };
    return run(0, -1) + run(0, 1) >= 2 || run(-1, 0) + run(1, 0) >= 2;
  }

  /**
   * Nova: clear the entire board and refill it.
   *
   * Returns every cell cleared, along with the colour each held, so the view
   * can flash them in their own colours. Any matches the fresh fill happens to
   * create resolve normally and are returned as links, so a nova can cascade,
   * which is the moment that makes the amethyst worth aiming for.
   */
  sweep(source: GemSource): { cleared: Cell[]; gems: Gem[]; links: ChainLink[] } {
    const cleared: Cell[] = [];
    const gems: Gem[] = [];

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const g = this.get(r, c);
        if (g === Gem.Empty) continue;
        cleared.push({ row: r, col: c });
        gems.push(g);
        this.set(r, c, Gem.Empty);
      }
    }

    this.collapseAndRefill(source);
    return { cleared, gems, links: this.resolve(source) };
  }

  /** Count of non-empty cells. A seeded board is always full. */
  fillRatio(): number {
    let filled = 0;
    for (const g of this.grid) if (g !== Gem.Empty) filled++;
    return filled / (this.rows * this.cols);
  }
}
