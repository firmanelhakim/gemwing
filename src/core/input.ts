/**
 * Input is deliberately reduced to a single edge-triggered signal: "tap".
 *
 * The whole design rests on one input. Keeping that constraint in the type
 * system, rather than in discipline, means no later feature can quietly add
 * a second button.
 *
 * A tap now carries WHERE it happened. That isn't a second input: the game
 * still reads a tap as "flap" and ignores the position. The coordinates exist
 * so on-screen buttons (mute, mode switch) can be hit-tested on a phone, where
 * there is no keyboard to press M or D on. Screens consume a tap for UI or
 * pass it through to the game; the game never sees two different signals.
 */
import { VW, VH, TOUCH_MIN } from '../game/config';

export interface Tap {
  /** Virtual-pixel coordinates, matching everything the renderer draws in. */
  x: number;
  y: number;
  /** True for keyboard taps, which have no position and can never hit UI. */
  keyboard: boolean;
}

export class Input {
  private pending: Tap | null = null;
  private disposers: Array<() => void> = [];

  constructor(private target: HTMLCanvasElement) {
    const press = (e: PointerEvent) => {
      e.preventDefault();
      this.pending = { ...this.toVirtual(e.clientX, e.clientY), keyboard: false };
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (e.repeat) return; // held keys must not autofire
        e.preventDefault();
        this.pending = { x: -1, y: -1, keyboard: true };
      }
    };

    target.addEventListener('pointerdown', press);
    window.addEventListener('keydown', onKey);
    this.disposers.push(
      () => target.removeEventListener('pointerdown', press),
      () => window.removeEventListener('keydown', onKey),
    );
  }

  /**
   * Map a client point into virtual pixels.
   *
   * Uses the live bounding rect rather than a cached scale, so this stays
   * correct through rotation, browser-chrome collapse, and the on-screen
   * keyboard appearing, all of which resize the canvas without a resize event
   * necessarily arriving before the next touch.
   */
  private toVirtual(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.target.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return { x: -1, y: -1 };
    return {
      x: ((clientX - r.left) / r.width) * VW,
      y: ((clientY - r.top) / r.height) * VH,
    };
  }

  /** Consumes the tap. Returns it at most once per press. */
  consume(): Tap | null {
    const t = this.pending;
    this.pending = null;
    return t;
  }

  dispose(): void {
    for (const d of this.disposers) d();
    this.disposers = [];
  }
}

/**
 * Hit-test helper with a minimum touch target.
 *
 * Drawn UI here is small: a mute icon is 14px of art. Fingers are not, and
 * the platform guidance everyone converged on is ~44 CSS px. At the common
 * phone scale of roughly 1 virtual px per CSS px that means the hit rect has
 * to be grown well past the artwork, which is why callers pass the visual box
 * and let this expand it rather than hand-tuning each one.
 */
export function hit(
  tap: Tap,
  x: number,
  y: number,
  w: number,
  h: number,
  min = TOUCH_MIN,
): boolean {
  if (tap.keyboard) return false;
  const gw = Math.max(0, min - w) / 2;
  const gh = Math.max(0, min - h) / 2;
  return (
    tap.x >= x - gw && tap.x <= x + w + gw && tap.y >= y - gh && tap.y <= y + h + gh
  );
}
