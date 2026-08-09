import { describe, it, expect } from 'vitest';
import { hit, type Tap } from '../core/input';
import { MUTE_BTN, HUD_STAT_RIGHT } from './draw-controls';
import { ENDLESS_TAB, DAILY_TAB } from './screens';
import { HUD_H, TOUCH_MIN, VW, CORRIDOR_BOTTOM } from '../game/config';

const tap = (x: number, y: number): Tap => ({ x, y, keyboard: false });

/** The rect a finger actually has to land in, after padding to TOUCH_MIN. */
function padded(b: { x: number; y: number; w: number; h: number }) {
  const gw = Math.max(0, TOUCH_MIN - b.w) / 2;
  const gh = Math.max(0, TOUCH_MIN - b.h) / 2;
  return { x: b.x - gw, y: b.y - gh, w: b.w + gw * 2, h: b.h + gh * 2 };
}

describe('hit', () => {
  it('accepts a tap inside the visual box', () => {
    expect(hit(tap(MUTE_BTN.x + 2, MUTE_BTN.y + 2), MUTE_BTN.x, MUTE_BTN.y, MUTE_BTN.w, MUTE_BTN.h)).toBe(true);
  });

  /**
   * The glyph is 18x16. A hit test that matched only the art would demand
   * pixel accuracy from a thumb, and the button would read as broken rather
   * than as small.
   */
  it('accepts a near miss, because fingers are not cursors', () => {
    const near = tap(MUTE_BTN.x - 10, MUTE_BTN.y - 10);
    expect(hit(near, MUTE_BTN.x, MUTE_BTN.y, MUTE_BTN.w, MUTE_BTN.h)).toBe(true);
  });

  it('rejects a tap outside the padded target', () => {
    const far = tap(MUTE_BTN.x - 40, MUTE_BTN.y + 8);
    expect(hit(far, MUTE_BTN.x, MUTE_BTN.y, MUTE_BTN.w, MUTE_BTN.h)).toBe(false);
  });

  it('never lets a keyboard tap hit a control', () => {
    // Keyboard taps carry no position. Without this guard their sentinel
    // coordinates would land wherever (-1, -1) happens to fall.
    const key: Tap = { x: -1, y: -1, keyboard: true };
    expect(hit(key, -20, -20, 60, 60)).toBe(false);
  });

  it('does not shrink a target that is already large enough', () => {
    // A 100px-wide box should not be padded outward at all.
    expect(hit(tap(-5, 10), 0, 0, 100, 100)).toBe(false);
  });
});

describe('mute button placement', () => {
  /**
   * The padded target must stay inside the HUD strip.
   *
   * At the first position I tried (y=40) the padding reached 14px past the
   * glyph and put live button area 14px into the corridor, so a flap aimed at
   * the top-right of the play field would silently mute the game mid-run, with
   * nothing on screen to explain it.
   */
  it('keeps its whole touch target out of the corridor', () => {
    const p = padded(MUTE_BTN);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y + p.h).toBeLessThanOrEqual(HUD_H);
  });

  it('keeps its whole touch target on screen', () => {
    const p = padded(MUTE_BTN);
    expect(p.x + p.w).toBeLessThanOrEqual(VW);
  });

  it('is reachable by a real finger', () => {
    const p = padded(MUTE_BTN);
    expect(p.w).toBeGreaterThanOrEqual(TOUCH_MIN);
    expect(p.h).toBeGreaterThanOrEqual(TOUCH_MIN);
  });
});

describe('HUD stat text', () => {
  /**
   * The first version drew the stat text to VW - 16 and the speaker at
   * VW - 32, so the glyph sat inside the text's own box and the two overlapped
   * on screen. Anchoring the text to HUD_STAT_RIGHT fixes it; this pins it.
   */
  it('ends clear of the mute button artwork', () => {
    expect(HUD_STAT_RIGHT).toBeLessThan(MUTE_BTN.x);
  });

  it('ends clear of the mute button touch target', () => {
    const p = padded(MUTE_BTN);
    expect(HUD_STAT_RIGHT).toBeLessThanOrEqual(p.x);
  });

  /**
   * The text is right-aligned, so it grows leftward and the right edge is the
   * only side that can collide. This checks the longest string the HUD can
   * actually produce still starts on screen.
   *
   * There is no DOM in this suite, so the width is bounded rather than
   * measured: 13px system-ui averages well under 8px per character even for
   * digits. Over-estimating is the safe direction: the failure being guarded
   * is text running off the left edge, so a loose bound that passes is a
   * layout with real slack, not a near miss.
   */
  it('leaves room on screen for the longest plausible readout', () => {
    const longest = 'daily 9999999  ·  999s';
    const upperBound = longest.length * 8;
    expect(HUD_STAT_RIGHT - upperBound).toBeGreaterThan(0);
  });
});

describe('mode tabs', () => {  it('are far enough apart not to overlap after padding', () => {
    const a = padded(ENDLESS_TAB);
    const b = padded(DAILY_TAB);
    expect(a.x + a.w).toBeLessThanOrEqual(b.x);
  });

  it('are on screen', () => {
    for (const t of [padded(ENDLESS_TAB), padded(DAILY_TAB)]) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x + t.w).toBeLessThanOrEqual(VW);
      expect(t.y + t.h).toBeLessThanOrEqual(CORRIDOR_BOTTOM);
    }
  });

  it('do not overlap the mute button', () => {
    const m = padded(MUTE_BTN);
    for (const t of [padded(ENDLESS_TAB), padded(DAILY_TAB)]) {
      const overlaps =
        t.x < m.x + m.w && t.x + t.w > m.x && t.y < m.y + m.h && t.y + t.h > m.y;
      expect(overlaps).toBe(false);
    }
  });

  it('routes a tap on each tab to the right mode', () => {
    const onEndless = tap(ENDLESS_TAB.x + 4, ENDLESS_TAB.y + 4);
    expect(hit(onEndless, ENDLESS_TAB.x, ENDLESS_TAB.y, ENDLESS_TAB.w, ENDLESS_TAB.h)).toBe(true);
    expect(hit(onEndless, DAILY_TAB.x, DAILY_TAB.y, DAILY_TAB.w, DAILY_TAB.h)).toBe(false);
  });
});
