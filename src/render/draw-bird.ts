/**
 * The bird, drawn as Canvas paths. No sprites.
 *
 * Squash-and-stretch: on flap the body compresses vertically and widens, then
 * springs back. It is a small effect that does a lot of the work in making a
 * tap feel like it had force behind it.
 */
import { BIRD_R } from '../game/config';
import { BIRD_BODY, BIRD_SHADE, BIRD_WING, BIRD_BEAK, BIRD_EYE } from './palette';
import type { Bird } from '../game/bird';

export function drawBird(
  ctx: CanvasRenderingContext2D,
  bird: Bird,
  alpha: number,
): void {
  const y = bird.renderY(alpha);
  const tilt = bird.renderTilt(alpha);

  // Ease the squash so the rebound overshoots slightly rather than easing flat.
  const s = bird.squash * bird.squash;
  const sx = 1 + s * 0.22;
  const sy = 1 - s * 0.2;

  ctx.save();
  ctx.translate(bird.x, y);
  ctx.rotate(tilt);
  ctx.scale(sx, sy);

  // Body
  ctx.fillStyle = BIRD_BODY;
  ctx.beginPath();
  ctx.ellipse(0, 0, BIRD_R * 1.15, BIRD_R, 0, 0, Math.PI * 2);
  ctx.fill();

  // Underside shading, clipped to the body for a soft two-tone.
  ctx.save();
  ctx.clip();
  ctx.fillStyle = BIRD_SHADE;
  ctx.beginPath();
  ctx.ellipse(0, BIRD_R * 0.62, BIRD_R * 1.2, BIRD_R * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Wing: flaps through one cycle after each tap, then rests.
  const beat = Math.sin(bird.wingPhase) * Math.max(0, 1 - bird.wingPhase / 9);
  ctx.fillStyle = BIRD_WING;
  ctx.beginPath();
  ctx.ellipse(-2, 1 + beat * 4, BIRD_R * 0.62, BIRD_R * 0.4, beat * 0.6, 0, Math.PI * 2);
  ctx.fill();

  // Beak
  ctx.fillStyle = BIRD_BEAK;
  ctx.beginPath();
  ctx.moveTo(BIRD_R * 0.95, -1.5);
  ctx.lineTo(BIRD_R * 1.75, 1);
  ctx.lineTo(BIRD_R * 0.95, 3.5);
  ctx.closePath();
  ctx.fill();

  // Eye
  ctx.fillStyle = BIRD_EYE;
  ctx.beginPath();
  ctx.arc(BIRD_R * 0.42, -BIRD_R * 0.3, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
