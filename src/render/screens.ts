/**
 * Title, leaderboard and death screens.
 *
 * Kept out of main.ts because screen layout is fiddly, verbose, and changes
 * for entirely different reasons than the simulation does.
 *
 * Everything here draws in virtual pixels against the same letterboxed
 * transform as the game, so no screen needs to know the real viewport size.
 *
 * ## Tappable regions
 *
 * The hit rectangles are exported alongside the drawing rather than duplicated
 * in main.ts. A button whose art and hit box are declared in two places drifts
 * the first time either moves, and the failure mode (a control that looks
 * right and does nothing) is one a phone player cannot diagnose or work
 * around.
 */
import { Gem } from '../game/board';
import type { Entry } from '../game/scores';
import { drawGem } from './draw-gems';
import { VW, CORRIDOR_Y, CORRIDOR_BOTTOM } from '../game/config';
import { HUD_TEXT, HUD_DIM } from './palette';
import { POWER_LEGEND } from './draw-powers';

const GOLD = '#ffd23f';
const GREEN = '#3ddc84';

/** Mode-tab geometry, shared by the drawing and the hit test. */
const TAB_W = 146;
const TAB_H = 46;
const TAB_Y = CORRIDOR_Y + 178;
export const ENDLESS_TAB = { x: VW / 2 - 82 - TAB_W / 2, y: TAB_Y - TAB_H / 2, w: TAB_W, h: TAB_H };
export const DAILY_TAB = { x: VW / 2 + 82 - TAB_W / 2, y: TAB_Y - TAB_H / 2, w: TAB_W, h: TAB_H };

/** Dim the corridor so overlay text stays legible over any terrain behind it. */
export function scrim(ctx: CanvasRenderingContext2D, alpha = 0.62): void {
  ctx.fillStyle = `rgba(5, 6, 15, ${alpha})`;
  ctx.fillRect(0, CORRIDOR_Y, VW, CORRIDOR_BOTTOM - CORRIDOR_Y);
}

function text(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = 'center',
): void {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

/**
 * The title screen.
 *
 * `pulse` drives the wordmark's gem so the screen isn't dead while waiting;
 * a fully static title reads as a game that hasn't loaded.
 */
export function drawTitle(
  ctx: CanvasRenderingContext2D,
  opts: {
    daily: boolean;
    bestEndless: number;
    bestDaily: number;
    playedToday: boolean;
    pulse: number;
  },
): void {
  scrim(ctx, 0.72);
  const cy = CORRIDOR_Y;

  // Wordmark.
  text(ctx, 'GEMWING', VW / 2, cy + 96, '800 46px system-ui, -apple-system, sans-serif', HUD_TEXT);
  drawGem(ctx, Gem.Amethyst, VW / 2, cy + 46, 15 + Math.sin(opts.pulse * 2) * 1.6);
  text(
    ctx,
    'fly the gap · grab the gem · your altitude picks the column',
    VW / 2,
    cy + 128,
    '500 12px system-ui, -apple-system, sans-serif',
    HUD_DIM,
  );

  // Mode selector. Two modes is the most a one-input game can offer without
  // needing a cursor, so this is a toggle rather than a menu. Both tabs are
  // tappable, so the mode is reachable without a keyboard.
  drawModeTab(ctx, ENDLESS_TAB, 'ENDLESS', !opts.daily, opts.bestEndless);
  drawModeTab(ctx, DAILY_TAB, 'DAILY', opts.daily, opts.bestDaily);

  const modeY = TAB_Y;
  text(
    ctx,
    opts.daily
      ? opts.playedToday
        ? "today's seed · already played, replay freely"
        : "today's seed · same run for everyone"
      : 'a fresh run every time',
    VW / 2,
    modeY + 42,
    '500 11px system-ui, -apple-system, sans-serif',
    HUD_DIM,
  );

  drawLegend(ctx, cy + 288);

  text(
    ctx,
    'TAP TO FLY',
    VW / 2,
    cy + 380,
    '800 22px system-ui, -apple-system, sans-serif',
    HUD_TEXT,
  );
  text(
    ctx,
    'tap a mode above · speaker toggles sound',
    VW / 2,
    cy + 408,
    '500 11px system-ui, -apple-system, sans-serif',
    HUD_DIM,
  );
}

function drawModeTab(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  label: string,
  active: boolean,
  best: number,
): void {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;

  ctx.fillStyle = active ? 'rgba(255, 210, 63, 0.16)' : 'rgba(255, 255, 255, 0.045)';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.strokeStyle = active ? GOLD : 'rgba(255,255,255,0.14)';
  ctx.lineWidth = active ? 2 : 1;
  ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);

  text(ctx, label, cx, cy - 8, '700 14px system-ui, -apple-system, sans-serif', active ? GOLD : HUD_DIM);
  text(
    ctx,
    best > 0 ? `best ${best}` : 'unplayed',
    cx,
    cy + 12,
    '500 11px system-ui, -apple-system, sans-serif',
    HUD_DIM,
  );
}

/**
 * Gem-to-power key.
 *
 * Five powers is more than anyone will infer from play, and the mapping is
 * arbitrary by nature: nothing about a green gem says "shield". Showing it
 * once up front costs a moment; discovering it by accident costs runs.
 */
function drawLegend(ctx: CanvasRenderingContext2D, y: number): void {
  text(
    ctx,
    'MATCH 4+ OF A COLOUR TO FIRE ITS POWER',
    VW / 2,
    y - 32,
    '700 10px system-ui, -apple-system, sans-serif',
    HUD_DIM,
  );

  const spacing = 76;
  const startX = VW / 2 - (spacing * (POWER_LEGEND.length - 1)) / 2;

  for (let i = 0; i < POWER_LEGEND.length; i++) {
    const [gem, label] = POWER_LEGEND[i]!;
    const x = startX + i * spacing;
    drawGem(ctx, gem, x, y, 11);
    text(ctx, label, x, y + 24, '600 10px system-ui, -apple-system, sans-serif', HUD_DIM);
  }
}

/**
 * The death screen.
 *
 * Shows the run's own numbers first, then where it placed. The order matters:
 * "what did I just do" is the question the player has at that instant, and a
 * leaderboard alone answers a question they haven't asked yet.
 */
export function drawDeath(
  ctx: CanvasRenderingContext2D,
  opts: {
    score: number;
    time: number;
    chain: number;
    rank: number;
    daily: boolean;
    top: readonly Entry[];
  },
): void {
  scrim(ctx, 0.72);
  const cy = CORRIDOR_Y;

  text(
    ctx,
    opts.daily ? 'DAILY RUN' : 'RUN OVER',
    VW / 2,
    cy + 40,
    '700 12px system-ui, -apple-system, sans-serif',
    HUD_DIM,
  );
  text(
    ctx,
    String(opts.score),
    VW / 2,
    cy + 82,
    '800 52px system-ui, -apple-system, sans-serif',
    opts.rank === 1 ? GOLD : HUD_TEXT,
  );

  if (opts.rank === 1) {
    text(ctx, 'NEW BEST', VW / 2, cy + 118, '800 14px system-ui, -apple-system, sans-serif', GOLD);
  } else if (opts.rank > 0) {
    text(
      ctx,
      `#${opts.rank} of your top ten`,
      VW / 2,
      cy + 118,
      '600 12px system-ui, -apple-system, sans-serif',
      GREEN,
    );
  }

  // Run stats, so a low-scoring run still has something to read.
  const statY = cy + 152;
  stat(ctx, VW / 2 - 70, statY, `${opts.time.toFixed(0)}s`, 'survived');
  stat(ctx, VW / 2 + 70, statY, opts.chain >= 2 ? `${opts.chain}×` : '—', 'best chain');

  drawBoard(ctx, cy + 210, opts.top, opts.score, opts.daily);

  text(
    ctx,
    'TAP TO RETRY',
    VW / 2,
    CORRIDOR_BOTTOM - 34,
    '700 16px system-ui, -apple-system, sans-serif',
    HUD_TEXT,
  );
}

function stat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  value: string,
  label: string,
): void {
  text(ctx, value, x, y, '700 22px system-ui, -apple-system, sans-serif', HUD_TEXT);
  text(ctx, label, x, y + 20, '500 10px system-ui, -apple-system, sans-serif', HUD_DIM);
}

/**
 * Top five, not top ten. Ten rows of small text is a wall nobody reads, and
 * the interesting comparison is always against the near neighbours.
 */
function drawBoard(
  ctx: CanvasRenderingContext2D,
  y: number,
  top: readonly Entry[],
  justScored: number,
  daily: boolean,
): void {
  text(
    ctx,
    daily ? "TODAY'S RUNS" : 'YOUR BEST',
    VW / 2,
    y,
    '700 10px system-ui, -apple-system, sans-serif',
    HUD_DIM,
  );

  if (top.length === 0) {
    text(ctx, 'no runs yet', VW / 2, y + 26, '500 12px system-ui, -apple-system, sans-serif', HUD_DIM);
    return;
  }

  const rowH = 21;
  const left = VW / 2 - 108;
  const right = VW / 2 + 108;
  // Highlight at most one row, or a tie would light up several and none of
  // them would be the run that just ended.
  let highlighted = false;

  for (let i = 0; i < Math.min(5, top.length); i++) {
    const e = top[i]!;
    const ry = y + 24 + i * rowH;
    const isMine = !highlighted && e.score === justScored;
    if (isMine) highlighted = true;

    const color = isMine ? GOLD : HUD_DIM;
    text(ctx, `${i + 1}`, left, ry, '600 11px system-ui, -apple-system, sans-serif', color, 'left');
    text(
      ctx,
      String(e.score),
      left + 34,
      ry,
      `${isMine ? 700 : 500} 13px system-ui, -apple-system, sans-serif`,
      isMine ? HUD_TEXT : HUD_DIM,
      'left',
    );
    text(
      ctx,
      `${e.time.toFixed(0)}s${e.chain >= 2 ? ` · ${e.chain}×` : ''}`,
      right,
      ry,
      '500 11px system-ui, -apple-system, sans-serif',
      color,
      'right',
    );
  }
}
