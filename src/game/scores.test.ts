import { describe, it, expect } from 'vitest';
import { Scores, type Store, type Entry } from './scores';

function memStore(): Store & { raw: Map<string, string> } {
  const raw = new Map<string, string>();
  return {
    raw,
    get: (k) => raw.get(k) ?? null,
    set: (k, v) => void raw.set(k, v),
  };
}

const entry = (score: number, extra: Partial<Entry> = {}): Entry => ({
  score,
  time: 60,
  chain: 2,
  day: 20260808,
  ...extra,
});

describe('scores', () => {
  it('starts empty', () => {
    const s = new Scores(memStore());
    expect(s.top(null)).toEqual([]);
    expect(s.best(null)).toBe(0);
  });

  it('ranks runs highest-first', () => {
    const s = new Scores(memStore());
    s.record(entry(100), null);
    s.record(entry(500), null);
    s.record(entry(250), null);

    expect(s.top(null).map((e) => e.score)).toEqual([500, 250, 100]);
    expect(s.best(null)).toBe(500);
  });

  it('reports the rank a run placed at', () => {
    const s = new Scores(memStore());
    expect(s.record(entry(100), null)).toBe(1);
    expect(s.record(entry(500), null)).toBe(1);
    expect(s.record(entry(250), null)).toBe(2);
    expect(s.record(entry(50), null)).toBe(4);
  });

  it('keeps only the top ten and reports 0 for runs that miss', () => {
    const s = new Scores(memStore());
    for (let i = 1; i <= 10; i++) s.record(entry(i * 100), null);
    expect(s.top(null)).toHaveLength(10);
    expect(s.record(entry(5), null)).toBe(0);
    expect(s.top(null)).toHaveLength(10);
  });

  it('persists across instances', () => {
    const store = memStore();
    new Scores(store).record(entry(777), null);
    expect(new Scores(store).best(null)).toBe(777);
  });

  it('keeps daily and endless separate', () => {
    const s = new Scores(memStore());
    s.record(entry(100), null);
    s.record(entry(900), 20260808);

    expect(s.best(null)).toBe(100);
    expect(s.best(20260808)).toBe(900);
  });

  it('knows whether today has been played', () => {
    const s = new Scores(memStore());
    expect(s.playedToday(20260808)).toBe(false);
    s.record(entry(10), 20260808);
    expect(s.playedToday(20260808)).toBe(true);
  });

  /**
   * Without pruning, a year of daily play grows the stored blob until a quota
   * error kills persistence outright, and it would fail silently, taking the
   * endless leaderboard with it.
   */
  it('discards previous days when a new day is recorded', () => {
    const s = new Scores(memStore());
    s.record(entry(100), 20260101);
    s.record(entry(200), 20260102);

    expect(s.top(20260101)).toEqual([]);
    expect(s.best(20260102)).toBe(200);
  });
});

describe('corrupt storage', () => {
  /**
   * localStorage is user-editable text. Every one of these used to be a crash
   * on the title screen, which is unrecoverable without devtools: the game
   * would appear permanently broken.
   */
  it('survives malformed JSON', () => {
    const store = memStore();
    store.raw.set('gemwing.scores.v1', '{not json');
    expect(new Scores(store).top(null)).toEqual([]);
  });

  it('survives a valid JSON value of the wrong shape', () => {
    const store = memStore();
    store.raw.set('gemwing.scores.v1', '"a string"');
    expect(new Scores(store).top(null)).toEqual([]);
  });

  it('drops entries with non-numeric scores', () => {
    const store = memStore();
    store.raw.set(
      'gemwing.scores.v1',
      JSON.stringify({ endless: [{ score: 'x' }, { score: 50 }, null, 7], daily: {} }),
    );
    expect(new Scores(store).top(null).map((e) => e.score)).toEqual([50]);
  });

  it('rejects NaN and Infinity', () => {
    const store = memStore();
    // JSON has no NaN literal, so these arrive as null after a round trip,
    // but a hand-edited blob can contain anything.
    store.raw.set(
      'gemwing.scores.v1',
      '{"endless":[{"score":1e999},{"score":100}],"daily":{}}',
    );
    expect(new Scores(store).top(null).map((e) => e.score)).toEqual([100]);
  });

  it('repairs missing secondary fields rather than dropping the run', () => {
    const store = memStore();
    store.raw.set('gemwing.scores.v1', JSON.stringify({ endless: [{ score: 300 }], daily: {} }));
    const e = new Scores(store).top(null)[0]!;
    expect(e.score).toBe(300);
    expect(e.time).toBe(0);
    expect(e.chain).toBe(0);
  });

  it('keeps working when the store denies writes', () => {
    // Safari private mode throws on setItem. Losing history is fine; failing
    // to start is not, so the throw has to be swallowed at the boundary.
    const hostile: Store = {
      get: () => null,
      set: () => {
        throw new Error('QuotaExceeded');
      },
    };
    const s = new Scores(hostile);
    expect(() => s.record(entry(10), null)).not.toThrow();
    // In-memory state still works for the current session.
    expect(s.best(null)).toBe(10);
  });

  it('keeps working when the store throws on read', () => {
    const hostile: Store = {
      get: () => {
        throw new Error('SecurityError');
      },
      set: () => {},
    };
    expect(() => new Scores(hostile)).not.toThrow();
  });
});
