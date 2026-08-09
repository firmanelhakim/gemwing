/**
 * On-screen controls.
 *
 * The game shipped its only non-flight controls as keyboard shortcuts, which
 * on a phone is the same as not shipping them: there is no keyboard, and no
 * way for the player to discover that. Anything the game tells you that you
 * can do has to be doable with the one input the platform actually has.
 *
 * Drawn as glyphs rather than words so they need no translation and no space.
 * The hit rectangles live next to the art and are exported for hit-testing;
 * see the note in screens.ts about why they aren't duplicated in main.ts.
 */
import { HUD_TEXT, HUD_DIM } from './palette';
import { VW, TOUCH_MIN } from '../game/config';

/**
 * Visual box for the mute button. The hit test pads this out to a finger.
 *
 * Both the position and the size are constrained, and draw-controls.test.ts
 * pins each:
 *
 *  - The *padded* rect must fit inside the HUD strip. With a TOUCH_MIN target
 *    and a 16px-tall glyph the padding reaches 14px in every direction, so a
 *    lower position would put live button area inside the corridor, where it
 *    would eat flap taps and mute the game mid-run for no reason the player
 *    could see. That also fixes the vertical position: the glyph has to sit
 *    near the top of the strip, so it cannot be moved to a row of its own.
 *  - The padded rect must also fit on screen. Taps outside the canvas never
 *    arrive, so overhang isn't a crash; it's just target area that silently
 *    isn't there, which is the same thing as a smaller button.
 *  - `w` covers the widest thing drawn, which is the muted slash at x+20,
 *    not the speaker cone. A box narrower than its own art pads from the
 *    wrong centre.
 */
export const MUTE_BTN = { x: VW - 32, y: 20, w: 20, h: 16 };

/**
 * Right edge for the HUD's right-aligned status text.
 *
 * Derived from the button rather than hand-placed. The first version put the
 * text at VW - 16 and the speaker at VW - 32, so the two drew on top of each
 * other: the glyph sat inside the text's own box. Anchoring here means the
 * text grows leftward from a point that is already clear of the button's
 * touch target, so it can never reach it however long the score gets.
 */
export const HUD_STAT_RIGHT = MUTE_BTN.x - (TOUCH_MIN - MUTE_BTN.w) / 2 - 6;

/**
 * Speaker glyph, with a slash when muted.
 *
 * In the HUD's top-right, away from the corridor: a control the thumb might
 * brush mid-flight would mute the game during a run, and the player would have
 * no idea what they did.
 */
export function drawMuteButton(ctx: CanvasRenderingContext2D, enabled: boolean): void {
  const { x, y, h } = MUTE_BTN;
  const cy = y + h / 2;

  ctx.save();
  ctx.strokeStyle = enabled ? HUD_TEXT : HUD_DIM;
  ctx.fillStyle = enabled ? HUD_TEXT : HUD_DIM;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';

  // Cone: a small rectangle at the left, flaring to a triangle.
  ctx.beginPath();
  ctx.moveTo(x, cy - 3);
  ctx.lineTo(x + 4, cy - 3);
  ctx.lineTo(x + 9, cy - h / 2);
  ctx.lineTo(x + 9, cy + h / 2);
  ctx.lineTo(x + 4, cy + 3);
  ctx.lineTo(x, cy + 3);
  ctx.closePath();
  ctx.fill();

  if (enabled) {
    // Two arcs for sound. Drawn only when on, so the state is legible at a
    // glance rather than requiring the player to find the slash.
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.arc(x + 10, cy, 4 + i * 3.5, -0.9, 0.9);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(x + 12, cy - 5);
    ctx.lineTo(x + 20, cy + 5);
    ctx.moveTo(x + 20, cy - 5);
    ctx.lineTo(x + 12, cy + 5);
    ctx.stroke();
  }

  ctx.restore();
}
