/**
 * Persistent run history.
 *
 * Two separate leaderboards, because they answer different questions. Endless
 * asks "how good are you"; daily asks "how did you do on this puzzle" and is
 * only comparable within a single day's seed.
 *
 * Storage is injected rather than reaching for localStorage directly, so the
 * logic is testable and so a browser that denies storage degrades to a working
 * game with no history rather than a crash on load.
 */

export interface Entry {
  score: number;
  /** Seconds survived. */
  time: number;
  /** Longest chain in the run. */
  chain: number;
  /** UTC date stamp, YYYYMMDD: the daily seed the run was played on. */
  day: number;
}

export interface Store {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/**
 * localStorage, wrapped so failures are non-fatal.
 *
 * Safari in private mode throws on setItem rather than returning an error, and
 * some embeds deny storage entirely. Losing a leaderboard is acceptable;
 * failing to start is not.
 */
export const browserStore: Store = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignored on purpose.
    }
  },
};

/**
 * Bumped whenever the stored shape changes. Old data is discarded rather than
 * migrated. It's a score list, and the alternative is migration code that
 * outlives the format it migrates from.
 */
const VERSION = 1;
const KEY = `gemwing.scores.v${VERSION}`;
const KEPT = 10;

interface Saved {
  endless: Entry[];
  /** Daily runs, keyed by seed day. Only the current day is ever shown. */
  daily: Record<string, Entry[]>;
}

export class Scores {
  private data: Saved = { endless: [], daily: {} };

  constructor(private store: Store) {
    this.load();
  }

  /**
   * Reads and writes are both guarded here, not only inside browserStore.
   *
   * An injected Store is an interface anyone can implement, and a storage
   * backend that throws is the normal case rather than the exotic one. Safari
   * private mode throws on write, sandboxed iframes throw on read. Trusting the
   * injected store to be well-behaved turns a denied permission into a game
   * that won't start.
   */
  private load(): void {
    let raw: string | null = null;
    try {
      raw = this.store.get(KEY);
    } catch {
      return;
    }
    if (!raw) return;

    try {
      const parsed = JSON.parse(raw) as Partial<Saved>;
      // Validate rather than trust: this is user-editable text, and a
      // malformed array here would crash the title screen on every load.
      this.data = {
        endless: sanitize(parsed.endless),
        daily: sanitizeDaily(parsed.daily),
      };
    } catch {
      this.data = { endless: [], daily: {} };
    }
  }

  private save(): void {
    try {
      this.store.set(KEY, JSON.stringify(this.data));
    } catch {
      // History is a nicety. The run that just ended still counts in memory.
    }
  }

  /** Record a run. Returns its 1-based rank, or 0 if it didn't place. */
  record(entry: Entry, daily: number | null): number {
    const list = daily === null ? this.data.endless : (this.data.daily[String(daily)] ??= []);

    list.push(entry);
    list.sort((a, b) => b.score - a.score);
    const rank = list.indexOf(entry) + 1;
    list.length = Math.min(list.length, KEPT);

    if (daily !== null) this.prune(daily);
    this.save();

    return rank <= KEPT ? rank : 0;
  }

  /**
   * Drop every day but the current one. Without this, a year of daily play
   * grows the blob until a quota error silently kills all persistence.
   */
  private prune(keep: number): void {
    for (const key of Object.keys(this.data.daily)) {
      if (key !== String(keep)) delete this.data.daily[key];
    }
  }

  top(daily: number | null): Entry[] {
    const list = daily === null ? this.data.endless : this.data.daily[String(daily)];
    return (list ?? []).slice(0, KEPT);
  }

  best(daily: number | null): number {
    return this.top(daily)[0]?.score ?? 0;
  }

  /** Whether today's daily run has already been played. */
  playedToday(daily: number): boolean {
    return (this.data.daily[String(daily)] ?? []).length > 0;
  }
}

function sanitize(list: unknown): Entry[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (e): e is Entry =>
        !!e &&
        typeof e === 'object' &&
        typeof (e as Entry).score === 'number' &&
        Number.isFinite((e as Entry).score),
    )
    .map((e) => ({
      score: Math.max(0, Math.floor(e.score)),
      time: Number.isFinite(e.time) ? Math.max(0, e.time) : 0,
      chain: Number.isFinite(e.chain) ? Math.max(0, Math.floor(e.chain)) : 0,
      day: Number.isFinite(e.day) ? e.day : 0,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, KEPT);
}

function sanitizeDaily(raw: unknown): Record<string, Entry[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, Entry[]> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const entries = sanitize(v);
    if (entries.length > 0) out[k] = entries;
  }
  return out;
}
