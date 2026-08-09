/**
 * Gem rendering.
 *
 * Every gem has both a distinct colour AND a distinct silhouette. Colour is
 * never the only channel carrying identity. Roughly 1 in 12 men have some
 * form of colour vision deficiency, and red/green gems side by side is exactly
 * the case that fails. Shape makes the board readable regardless.
 */
import { Gem } from '../game/board';

export const GEM_COLORS: Record<number, string> = {
  [Gem.Ruby]: '#ff4d6d',
  [Gem.Sapphire]: '#4dabff',
  [Gem.Emerald]: '#3ddc84',
  [Gem.Topaz]: '#ffd23f',
  [Gem.Amethyst]: '#b388ff',
};

const GEM_HILITE: Record<number, string> = {
  [Gem.Ruby]: '#ff9fb2',
  [Gem.Sapphire]: '#a5d5ff',
  [Gem.Emerald]: '#9bf0c0',
  [Gem.Topaz]: '#ffe999',
  [Gem.Amethyst]: '#dcc5ff',
};

/** Traces each gem's silhouette. Path only; caller fills and strokes. */
function shapePath(ctx: CanvasRenderingContext2D, gem: Gem, x: number, y: number, r: number) {
  ctx.beginPath();
  switch (gem) {
    case Gem.Ruby: // diamond
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.8, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r * 0.8, y);
      ctx.closePath();
      break;

    case Gem.Sapphire: { // hexagon
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }

    case Gem.Emerald: // teardrop
      ctx.moveTo(x, y - r);
      ctx.bezierCurveTo(x + r, y - r * 0.2, x + r * 0.7, y + r, x, y + r);
      ctx.bezierCurveTo(x - r * 0.7, y + r, x - r, y - r * 0.2, x, y - r);
      ctx.closePath();
      break;

    case Gem.Topaz: { // rotated square
      const s = r * 0.78;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.rect(-s, -s, s * 2, s * 2);
      ctx.restore();
      break;
    }

    case Gem.Amethyst: // triangle
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.92, y + r * 0.7);
      ctx.lineTo(x - r * 0.92, y + r * 0.7);
      ctx.closePath();
      break;
  }
}

export function drawGem(
  ctx: CanvasRenderingContext2D,
  gem: Gem,
  x: number,
  y: number,
  r: number,
  glow = false,
): void {
  if (gem === Gem.Empty) return;

  if (glow) {
    ctx.save();
    ctx.shadowColor = GEM_COLORS[gem] ?? '#fff';
    ctx.shadowBlur = 14;
  }

  shapePath(ctx, gem, x, y, r);
  ctx.fillStyle = GEM_COLORS[gem] ?? '#fff';
  ctx.fill();

  if (glow) ctx.restore();

  // Facet highlight: a bright wedge in the upper-left sells "gem" over "blob".
  ctx.save();
  shapePath(ctx, gem, x, y, r);
  ctx.clip();
  ctx.fillStyle = GEM_HILITE[gem] ?? '#fff';
  ctx.beginPath();
  ctx.moveTo(x - r, y - r);
  ctx.lineTo(x + r * 0.35, y - r);
  ctx.lineTo(x - r, y + r * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1.2;
  shapePath(ctx, gem, x, y, r);
  ctx.stroke();
}
