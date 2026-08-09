/**
 * Procedural parallax background. No image assets: everything is Canvas
 * paths, so the whole game ships as a single JS bundle.
 */
import { VW, CORRIDOR_Y, CORRIDOR_BOTTOM } from '../game/config';
import {
  SKY_TOP,
  SKY_MID,
  SKY_LOW,
  SKY_HORIZON,
  HILL_FAR,
  HILL_NEAR,
  GROUND,
} from './palette';

/** Deterministic hill silhouette: a sum of sines, so it tiles without a seam. */
function hillHeight(x: number, seed: number): number {
  return (
    Math.sin(x * 0.0062 + seed) * 26 +
    Math.sin(x * 0.0131 + seed * 2.3) * 14 +
    Math.sin(x * 0.0287 + seed * 4.1) * 6
  );
}

function drawHills(
  ctx: CanvasRenderingContext2D,
  scrollX: number,
  baseY: number,
  seed: number,
  color: string,
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, CORRIDOR_BOTTOM);
  for (let x = 0; x <= VW; x += 6) {
    ctx.lineTo(x, baseY + hillHeight(x + scrollX, seed));
  }
  ctx.lineTo(VW, CORRIDOR_BOTTOM);
  ctx.closePath();
  ctx.fill();
}

export function drawBackground(ctx: CanvasRenderingContext2D, scrollX: number): void {
  const sky = ctx.createLinearGradient(0, CORRIDOR_Y, 0, CORRIDOR_BOTTOM);
  sky.addColorStop(0, SKY_TOP);
  sky.addColorStop(0.42, SKY_MID);
  sky.addColorStop(0.76, SKY_LOW);
  sky.addColorStop(1, SKY_HORIZON);
  ctx.fillStyle = sky;
  ctx.fillRect(0, CORRIDOR_Y, VW, CORRIDOR_BOTTOM - CORRIDOR_Y);

  // Far layer moves slowest, which is the parallax depth cue.
  drawHills(ctx, scrollX * 0.12, CORRIDOR_BOTTOM - 96, 0.7, HILL_FAR);
  drawHills(ctx, scrollX * 0.28, CORRIDOR_BOTTOM - 52, 3.1, HILL_NEAR);

  ctx.fillStyle = GROUND;
  ctx.fillRect(0, CORRIDOR_BOTTOM - 14, VW, 14);
}
