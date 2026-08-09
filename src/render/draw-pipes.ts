/**
 * Pipes, drawn as Canvas paths.
 *
 * Each pipe gets a vertical gradient and a lip at the gap edge. The lip does
 * real work beyond decoration: it's a high-contrast horizontal marker on the
 * exact line the player must clear, which makes the gap edge readable in
 * peripheral vision while their attention is on the board.
 */
import { PIPE_W, CORRIDOR_Y } from '../game/config';
import { PIPE_BODY, PIPE_LIGHT, PIPE_DARK, PIPE_RIM } from './palette';
import { FLOOR_Y, type Pipe } from '../game/terrain';

const LIP_H = 16;
const LIP_OVER = 5;

function pipeGradient(ctx: CanvasRenderingContext2D, x: number): CanvasGradient {
  const g = ctx.createLinearGradient(x, 0, x + PIPE_W, 0);
  g.addColorStop(0, PIPE_DARK);
  g.addColorStop(0.28, PIPE_LIGHT);
  g.addColorStop(0.55, PIPE_BODY);
  g.addColorStop(1, PIPE_DARK);
  return g;
}

function segment(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
  lipAtTop: boolean,
) {
  if (h <= 0) return;

  ctx.fillStyle = pipeGradient(ctx, x);
  ctx.fillRect(x, y, PIPE_W, h);

  // The lip sits at the end facing the gap.
  const lipY = lipAtTop ? y : y + h - LIP_H;
  ctx.fillStyle = pipeGradient(ctx, x - LIP_OVER);
  ctx.fillRect(x - LIP_OVER, lipY, PIPE_W + LIP_OVER * 2, LIP_H);

  ctx.strokeStyle = PIPE_RIM;
  ctx.lineWidth = 2;
  ctx.beginPath();
  const edgeY = lipAtTop ? y + 1 : y + h - 1;
  ctx.moveTo(x - LIP_OVER, edgeY);
  ctx.lineTo(x + PIPE_W + LIP_OVER, edgeY);
  ctx.stroke();
}

export function drawPipes(ctx: CanvasRenderingContext2D, pipes: readonly Pipe[]): void {
  for (const p of pipes) {
    if (!p.active) continue;
    // Upper pipe hangs from the ceiling; its lip faces down at the gap.
    segment(ctx, p.x, CORRIDOR_Y, p.gapY - CORRIDOR_Y, false);
    // Lower pipe rises from the floor; its lip faces up at the gap.
    const belowY = p.gapY + p.gapH;
    segment(ctx, p.x, belowY, FLOOR_Y - belowY, true);
  }
}
