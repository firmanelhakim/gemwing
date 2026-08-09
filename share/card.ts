/**
 * Share-card generator.
 *
 * Produces the 1200x630 og:image that link previews render on Reddit, Slack,
 * Discord, Bluesky, and Mastodon. Not part of the game bundle: this is a
 * separate Vite entry point, run by hand when the art or palette changes.
 *
 *   npm run share      # then click "Download share.png"
 *
 * ## Why simulate rather than pose
 *
 * The card composes by running the real simulation forward (see sim.ts) and
 * calling the real draw functions. Hand-posing a scene would mean a second
 * copy of the geometry that silently rots the moment a palette entry or a
 * silhouette changes, and a promotional image that no longer matches the game
 * is worse than no image. The cost is that the frame has to be found rather
 * than authored, which is what sim.ts scoreFrame() is for.
 *
 * ## Why a browser and not a headless render
 *
 * The draw code targets a real CanvasRenderingContext2D. Node has no such
 * thing without a native canvas dependency, and this project ships zero
 * runtime dependencies on purpose. A page you open once is a smaller price
 * than a compiled dependency whose only job is making a PNG.
 */
import { GEM_R, drawY, flyingPos } from '../src/game/gems';
import { drawBackground } from '../src/render/background';
import { drawPipes } from '../src/render/draw-pipes';
import { drawGem } from '../src/render/draw-gems';
import { drawBandTargets } from '../src/render/draw-board';
import { drawBird } from '../src/render/draw-bird';
import { BAND_HILITE, BAND_LINE, HUD_TEXT, HUD_DIM } from '../src/render/palette';
import { findFrame, previewsFor, runTo, SEED } from './sim';
import {
  VW,
  VH,
  DT,
  BAND_COUNT,
  BAND_H,
  CORRIDOR_Y,
  CORRIDOR_BOTTOM,
  tierAt,
} from '../src/game/config';

/** Open Graph's recommended size, and what every major scraper crops to. */
const CARD_W = 1200;
const CARD_H = 630;

/** Draw one simulated frame into a 450x800 context, as the game would. */
function drawFrameAt(ctx: CanvasRenderingContext2D, t: number): void {
  const run = runTo(t);
  const { bird, terrain, gems, board, view } = run;
  const band = bird.band();
  const previews = previewsFor(run, t);

  // Distance scrolled, for the parallax phase. The background is a pure
  // function of this, so it needs no simulation of its own. Approximated from
  // the tier at t rather than integrated, which is exact inside tier 0 and
  // close enough later: the hills are a sum of sines with no landmark to be
  // out of step with.
  const scrollX = tierAt(t).scroll * t;

  ctx.fillStyle = '#05060f';
  ctx.fillRect(0, 0, VW, VH);
  drawBackground(ctx, scrollX);

  // Band lines, matching drawBands() in main.ts.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, CORRIDOR_Y, VW, CORRIDOR_BOTTOM - CORRIDOR_Y);
  ctx.clip();
  for (let i = 0; i < BAND_COUNT; i++) {
    const y = CORRIDOR_Y + i * BAND_H;
    if (i === band) {
      ctx.fillStyle = BAND_HILITE;
      ctx.fillRect(0, y, VW, BAND_H);
    }
    ctx.strokeStyle = i === band ? BAND_LINE : 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(VW, y + 0.5);
    ctx.stroke();
  }
  ctx.restore();

  // Pulse is a live animation phase in game. Frozen at 0.5 here, the midpoint
  // of its range, so the markers show at their average weight.
  drawBandTargets(ctx, previews, band, 0.5);
  drawPipes(ctx, terrain.pipes);

  for (const g of gems.free) {
    if (g.active) drawGem(ctx, g.gem, g.x, drawY(g), GEM_R, true);
  }
  for (const f of gems.flying) {
    if (!f.active) continue;
    const [x, y] = flyingPos(f);
    drawGem(ctx, f.gem, x, y, GEM_R * (1 - f.t * 0.25), true);
  }

  // alpha=1 means "no interpolation": the sim is paused exactly on a step
  // boundary, so the current position is the one to draw.
  drawBird(ctx, bird, 1);
  view.draw(ctx, board, band, previews);
}

/**
 * Compose the landscape card from the portrait game.
 *
 * The game is 450x800 and the card is 1200x630, so the play area cannot simply
 * be scaled in: it would either letterbox to slivers or crop the board away.
 * Instead the frame is drawn at native size and placed to the right, with the
 * title and hook set beside it. That also gives the text room to be legible in
 * a feed thumbnail, which a full-bleed screenshot never is.
 */
function compose(card: CanvasRenderingContext2D, frame: HTMLCanvasElement): void {
  const grad = card.createLinearGradient(0, 0, CARD_W, CARD_H);
  grad.addColorStop(0, '#0b0820');
  grad.addColorStop(1, '#241541');
  card.fillStyle = grad;
  card.fillRect(0, 0, CARD_W, CARD_H);

  // The play area, bled off the bottom edge so it reads as a window into the
  // game rather than a screenshot pasted onto a background.
  const scale = 0.82;
  const fw = VW * scale;
  const fh = VH * scale;
  const fx = CARD_W - fw - 90;
  const fy = CARD_H - fh + 150;

  card.save();
  card.shadowColor = 'rgba(0,0,0,0.55)';
  card.shadowBlur = 40;
  card.shadowOffsetY = 10;
  card.fillStyle = '#05060f';
  card.fillRect(fx, fy, fw, fh);
  card.restore();

  card.drawImage(frame, fx, fy, fw, fh);

  // Fade the bottom of the frame into the card, so the hard edge where the
  // play area runs off the card doesn't read as a mistake.
  const fade = card.createLinearGradient(0, CARD_H - 90, 0, CARD_H);
  fade.addColorStop(0, 'rgba(11, 8, 32, 0)');
  fade.addColorStop(1, 'rgba(11, 8, 32, 1)');
  card.fillStyle = fade;
  card.fillRect(fx, CARD_H - 90, fw, 90);

  const left = 90;
  card.textAlign = 'left';
  card.textBaseline = 'alphabetic';

  card.fillStyle = HUD_TEXT;
  card.font = '800 84px system-ui, -apple-system, sans-serif';
  card.fillText('Gemwing', left, 232);

  card.fillStyle = 'rgba(255, 210, 63, 0.95)';
  card.font = '700 31px system-ui, -apple-system, sans-serif';
  card.fillText('Your altitude is your puzzle input.', left, 292);

  card.fillStyle = HUD_DIM;
  card.font = '400 25px system-ui, -apple-system, sans-serif';
  card.fillText('Fly the corridor with one finger. The band', left, 350);
  card.fillText("you're in when you grab a gem decides which", left, 384);
  card.fillText('column it drops into on the board below.', left, 418);

  // Call to action. A preview card is a button that doesn't look like one, so
  // the pill says what clicking it does. Drawn as a filled shape rather than
  // more text because at feed-thumbnail size it has to read as a target before
  // any of the words are legible.
  //
  // Width is measured rather than fixed. system-ui resolves to a different
  // font on every OS this is generated from, so any hardcoded width is right
  // on one machine and clips the label on the next.
  const cta = 'Play free in browser';
  const ctaY = 470;
  const ctaH = 56;
  const ctaPadX = 34;

  card.font = '700 23px system-ui, -apple-system, sans-serif';
  const ctaW = card.measureText(cta).width + ctaPadX * 2;

  card.fillStyle = '#ffd23f';
  roundRect(card, left, ctaY, ctaW, ctaH, ctaH / 2);
  card.fill();

  card.fillStyle = '#241541';
  card.textBaseline = 'middle';
  card.fillText(cta, left + ctaPadX, ctaY + ctaH / 2 + 1);
  card.textBaseline = 'alphabetic';

  card.fillStyle = 'rgba(244, 238, 255, 0.34)';
  card.font = '600 22px system-ui, -apple-system, sans-serif';
  card.fillText('TypeScript + Canvas 2D  ·  no engine  ·  no assets', left, 572);
}

/** Rounded rectangle path. Local copy: draw-board.ts keeps its own private one. */
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const frameCanvas = document.createElement('canvas');
frameCanvas.width = VW;
frameCanvas.height = VH;
const frameCtx = frameCanvas.getContext('2d')!;

const cardCanvas = document.getElementById('card') as HTMLCanvasElement;
cardCanvas.width = CARD_W;
cardCanvas.height = CARD_H;
const cardCtx = cardCanvas.getContext('2d')!;

const best = findFrame();
drawFrameAt(frameCtx, best.t);
compose(cardCtx, frameCanvas);

document.getElementById('meta')!.textContent =
  `frame at ${best.t.toFixed(2)}s (score ${best.score.toFixed(0)}), ` +
  `seed 0x${SEED.toString(16)}, step ${DT.toFixed(5)}s`;

document.getElementById('save')!.addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = 'share.png';
  a.href = cardCanvas.toDataURL('image/png');
  a.click();
});
