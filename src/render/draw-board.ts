/**
 * Board rendering, plus the animation state the pure Board deliberately lacks.
 *
 * Board resolves instantly and synchronously, but showing the result
 * instantly would make cascades invisible, and cascades are the payoff. So the
 * view keeps its own clock: cells that were cleared keep drawing for a moment
 * as a shrinking flash, and newly landed gems pop in.
 *
 * The player must never wait for this. The simulation has already moved on;
 * this is purely a visual echo.
 */
import { Board, Gem, type Cell } from '../game/board';
import { BOARD_X, BOARD_Y, BOARD_W, BOARD_H, BOARD_COLS, BOARD_ROWS, CELL, CORRIDOR_BOTTOM, CORRIDOR_Y, BAND_H, BIRD_X, BIRD_R } from '../game/config';
import { BOARD_BG, BOARD_CELL, BOARD_EDGE, BAND_HILITE, BAND_LINE, BAND_MARK, BAND_MARK_STRONG } from './palette';
import { drawGem, GEM_COLORS } from './draw-gems';
import type { ColumnPreview } from '../game/preview';
import { worthShowing } from '../game/preview';

interface Flash {
  row: number;
  col: number;
  gem: Gem;
  life: number;
}

const FLASH_TIME = 0.34;
const POP_TIME = 0.18;

export class BoardView {
  private flashes: Flash[] = [];
  /** Cell key -> remaining pop time, for gems that just landed. */
  private pops = new Map<number, number>();

  clearAnims(): void {
    this.flashes.length = 0;
    this.pops.clear();
  }

  flash(cells: readonly Cell[], gemAt: (c: Cell) => Gem): void {
    for (const c of cells) {
      this.flashes.push({ row: c.row, col: c.col, gem: gemAt(c), life: FLASH_TIME });
    }
  }

  pop(row: number, col: number, cols: number): void {
    this.pops.set(row * cols + col, POP_TIME);
  }

  step(dt: number): void {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]!;
      f.life -= dt;
      if (f.life <= 0) this.flashes.splice(i, 1);
    }
    for (const [k, v] of this.pops) {
      const next = v - dt;
      if (next <= 0) this.pops.delete(k);
      else this.pops.set(k, next);
    }
  }

  draw(
    ctx: CanvasRenderingContext2D,
    board: Board,
    activeCol: number,
    previews: readonly ColumnPreview[] | null,
  ): void {
    // The conveyor board is always full by construction, so there is no
    // "filling up" pressure to visualise. The tension lives in the flying.
    ctx.fillStyle = BOARD_BG;
    roundRect(ctx, BOARD_X - 8, BOARD_Y - 8, BOARD_W + 16, BOARD_H + 16, 10);
    ctx.fill();

    // Active column highlight, drawn under the cells.
    ctx.fillStyle = BAND_HILITE;
    ctx.fillRect(BOARD_X + activeCol * CELL, BOARD_Y - 8, CELL, BOARD_H + 16);

    // Scoring columns, marked on the board itself.
    //
    // Chain columns get a doubled border rather than only a different hue:
    // green and gold are indistinguishable under deuteranopia (see the tab in
    // drawBandTargets for the measurement). Line weight carries the same
    // distinction through a channel that colour blindness doesn't touch.
    if (previews) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const p = previews[c];
        if (!p || p.clears === 0) continue;
        const strong = p.chain >= 2;
        const tint = strong ? BAND_MARK_STRONG : BAND_MARK;
        ctx.fillStyle = `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${strong ? 0.2 : 0.14})`;
        ctx.fillRect(BOARD_X + c * CELL, BOARD_Y - 8, CELL, BOARD_H + 16);
        ctx.strokeStyle = `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${strong ? 0.85 : 0.6})`;
        ctx.lineWidth = strong ? 2 : 1.5;
        ctx.strokeRect(BOARD_X + c * CELL + 1, BOARD_Y - 7, CELL - 2, BOARD_H + 14);
        if (strong) {
          ctx.strokeRect(BOARD_X + c * CELL + 4, BOARD_Y - 4, CELL - 8, BOARD_H + 8);
        }
      }
    }

    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const x = BOARD_X + c * CELL;
        const y = BOARD_Y + r * CELL;

        ctx.fillStyle = BOARD_CELL;
        roundRect(ctx, x + 2, y + 2, CELL - 4, CELL - 4, 5);
        ctx.fill();

        const gem = board.get(r, c);
        if (gem === Gem.Empty) continue;

        const popLeft = this.pops.get(r * BOARD_COLS + c) ?? 0;
        // Overshoot on landing: scale past 1 then settle.
        const pop = popLeft > 0 ? 1 + Math.sin((popLeft / POP_TIME) * Math.PI) * 0.3 : 1;

        drawGem(ctx, gem, x + CELL / 2, y + CELL / 2, (CELL / 2 - 5) * pop);
      }
    }

    // Clear flashes: expanding, fading rings where gems used to be.
    for (const f of this.flashes) {
      const t = f.life / FLASH_TIME;
      const x = BOARD_X + f.col * CELL + CELL / 2;
      const y = BOARD_Y + f.row * CELL + CELL / 2;
      ctx.globalAlpha = t;
      ctx.strokeStyle = GEM_COLORS[f.gem] ?? '#fff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, (CELL / 2 - 4) * (1.6 - t * 0.6), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.strokeStyle = BOARD_EDGE;
    ctx.lineWidth = 1;
    roundRect(ctx, BOARD_X - 8, BOARD_Y - 8, BOARD_W + 16, BOARD_H + 16, 10);
    ctx.stroke();

    // The connector: ties the highlighted flight band to its column. This is
    // the single most important piece of UI in the game. Without it the
    // vertical-to-horizontal mapping is a puzzle the player has to solve
    // mid-flight.
    ctx.strokeStyle = BAND_LINE;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    const cx = BOARD_X + activeCol * CELL + CELL / 2;
    ctx.moveTo(cx, CORRIDOR_BOTTOM);
    ctx.lineTo(cx, BOARD_Y - 8);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function roundRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/**
 * Band targets, drawn IN THE CORRIDOR.
 *
 * This is the fix for the real problem. Marking scoring columns on the board
 * is useless if the player only looks at the board between pipes, and they
 * do, because during a gap every bit of attention is on the gap.
 *
 * So the same information is mirrored into the flight area, on the left edge,
 * at the altitude the player must actually reach. It turns "solve a match-3
 * board, then convert the answer to an altitude" into "fly to the glowing
 * band", which is a flying problem, the skill this game is about.
 *
 * ## Why the markers stop short of the bird
 *
 * The bird flies at a fixed x, and an earlier version drew the wash and the
 * active-band outline straight through it. Playtest read: a rectangle that
 * appears around the bird in some bands and not others looks exactly like a
 * debug hitbox someone forgot to remove. Everything here now ends before the
 * bird's leading edge, so the marker is unambiguously scenery.
 */
const MARKER_W = BIRD_X - BIRD_R - 16;

export function drawBandTargets(
  ctx: CanvasRenderingContext2D,
  previews: readonly ColumnPreview[] | null,
  activeBand: number,
  pulse: number,
): void {
  if (!previews) return;

  for (let band = 0; band < previews.length; band++) {
    const p = previews[band]!;
    // Only opportunities worth diverting for. See worthShowing() for the
    // measurements behind the threshold. Showing every scoring column lit a
    // third of the screen on 94% of gems, which players read as wallpaper and
    // responded to by flying at the nearest patch.
    if (!worthShowing(p)) continue;

    const y = CORRIDOR_Y + band * BAND_H;
    const strong = p.chain >= 2;
    const base = strong ? BAND_MARK_STRONG : BAND_MARK;
    const breathe = 0.5 + 0.5 * Math.sin(pulse * 4);
    const alpha = (strong ? 0.30 : 0.18) + breathe * 0.12;

    // Band wash, brightest at the left edge where the marker sits, fading out
    // so it never competes with the pipes the player is threading.
    const grad = ctx.createLinearGradient(0, 0, MARKER_W, 0);
    grad.addColorStop(0, `rgba(${base[0]}, ${base[1]}, ${base[2]}, ${alpha})`);
    grad.addColorStop(1, `rgba(${base[0]}, ${base[1]}, ${base[2]}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, MARKER_W, BAND_H);

    // Solid tab at the very edge, readable in peripheral vision.
    //
    // ## Why the tab is notched for chains
    //
    // Green and gold are the pair that collapses under deuteranopia: simulated,
    // rgb(61,220,132) and rgb(255,210,63) both land on near-identical yellows
    // (187,187,137) and (226,226,56), a luminance contrast of 1.43:1. That is
    // effectively the same colour, and roughly 1 in 12 men see it that way.
    //
    // The gems solve this with distinct silhouettes and the label text below
    // spells the difference out, but the label is 11px, and the tab exists
    // precisely to be read *without* looking at it. A cue that only resolves on
    // direct inspection can't do the job the tab is here for.
    //
    // So the tab carries the distinction in its shape: a chain tab is split
    // into stacked segments, a plain one is solid. Legible in the periphery,
    // and it survives the colours being indistinguishable.
    ctx.fillStyle = `rgba(${base[0]}, ${base[1]}, ${base[2]}, ${strong ? 0.95 : 0.75})`;
    if (strong) {
      const segs = 3;
      const gapPx = 3;
      const segH = (BAND_H - 6 - gapPx * (segs - 1)) / segs;
      for (let i = 0; i < segs; i++) {
        ctx.fillRect(0, y + 3 + i * (segH + gapPx), 5, segH);
      }
    } else {
      ctx.fillRect(0, y + 3, 5, BAND_H - 6);
    }

    // Payoff size, so a big chain is worth diverting for and a small one isn't.
    ctx.fillStyle = `rgba(${base[0]}, ${base[1]}, ${base[2]}, 0.9)`;
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      strong ? `${p.chain}× CHAIN` : `+${p.clears}`,
      11,
      y + BAND_H / 2,
    );

    if (band === activeBand) {
      // Already in the right band, so confirm it, so the player learns the
      // mapping rather than just chasing the marker.
      //
      // A widening tab rather than an outline: it says the same thing without
      // enclosing anything, so there's no shape for the eye to mistake for a
      // box drawn around the bird.
      ctx.fillStyle = `rgba(${base[0]}, ${base[1]}, ${base[2]}, 0.95)`;
      ctx.fillRect(0, y + 3, 11, BAND_H - 6);

      // Chevron pointing into the band, at the left edge and well clear of the
      // bird: motion the eye catches without adding a rectangle.
      const nudge = 2 + breathe * 3;
      ctx.strokeStyle = `rgba(${base[0]}, ${base[1]}, ${base[2]}, 0.9)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(64 + nudge, y + BAND_H / 2 - 5);
      ctx.lineTo(69 + nudge, y + BAND_H / 2);
      ctx.lineTo(64 + nudge, y + BAND_H / 2 + 5);
      ctx.stroke();
    }
  }
}
