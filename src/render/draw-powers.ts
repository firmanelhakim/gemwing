/**
 * Power effects, drawn in the corridor.
 *
 * Every power here changes how flying works, so every power has to be visible
 * where the player is already looking, in the flight area, not on the board.
 * A power the player can't see is a number they have to take on faith.
 */
import { LASER_RANGE, MAGNET_RADIUS, type Powers } from '../game/powers';
import { Gem } from '../game/board';
import { GEM_COLORS } from './draw-gems';
import { VW, CORRIDOR_Y, CORRIDOR_BOTTOM, BIRD_X, BIRD_R, HUD_H } from '../game/config';
import { HUD_DIM } from './palette';

/**
 * Laser beam. Only drawn during its brief flash, since the laser is
 * instantaneous, so this is an afterimage explaining what just happened to the
 * pipes.
 */
export function drawLaser(ctx: CanvasRenderingContext2D, powers: Powers, birdY: number): void {
  if (powers.laserFlash <= 0) return;
  const t = powers.laserFlash / 0.3;
  const red = GEM_COLORS[Gem.Ruby]!;

  ctx.save();
  ctx.globalAlpha = t;

  // Wide soft core plus a hot thin line, so it reads as energy rather than a
  // flat rectangle.
  ctx.fillStyle = red;
  ctx.globalAlpha = t * 0.28;
  ctx.fillRect(BIRD_X, birdY - 16 * t, Math.min(LASER_RANGE, VW - BIRD_X), 32 * t);

  ctx.globalAlpha = t * 0.95;
  ctx.fillStyle = '#fff';
  ctx.fillRect(BIRD_X, birdY - 2.5 * t, Math.min(LASER_RANGE, VW - BIRD_X), 5 * t);

  ctx.restore();
}

/** Magnet field: a pulsing ring showing exactly how far the pull reaches. */
export function drawMagnet(
  ctx: CanvasRenderingContext2D,
  powers: Powers,
  birdY: number,
  pulse: number,
): void {
  if (powers.lodestone <= 0) return;
  // Fade out over the last second so the power's end is telegraphed rather
  // than a surprise the player only notices by missing a gem.
  const fade = Math.min(1, powers.lodestone);
  const breathe = 0.5 + 0.5 * Math.sin(pulse * 6);

  ctx.save();
  ctx.strokeStyle = GEM_COLORS[Gem.Topaz]!;
  ctx.globalAlpha = fade * (0.18 + breathe * 0.16);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(BIRD_X, birdY, MAGNET_RADIUS * (0.94 + breathe * 0.06), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Shield bubbles around the bird, one ring per charge held. */
export function drawShields(ctx: CanvasRenderingContext2D, powers: Powers, birdY: number): void {
  if (powers.shields <= 0) return;

  ctx.save();
  ctx.strokeStyle = GEM_COLORS[Gem.Emerald]!;
  for (let i = 0; i < powers.shields; i++) {
    ctx.globalAlpha = 0.5 - i * 0.11;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(BIRD_X, birdY, BIRD_R + 7 + i * 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Chrono tint. A vignette rather than a full wash, because the corridor still
 * has to be readable, and slow-motion is already felt in the controls.
 */
export function drawChrono(ctx: CanvasRenderingContext2D, powers: Powers): void {
  if (powers.chrono <= 0) return;
  const fade = Math.min(1, powers.chrono);
  const h = CORRIDOR_BOTTOM - CORRIDOR_Y;

  ctx.save();
  const grad = ctx.createLinearGradient(0, CORRIDOR_Y, 0, CORRIDOR_BOTTOM);
  const blue = 'rgba(90, 150, 255,';
  grad.addColorStop(0, `${blue} ${0.16 * fade})`);
  grad.addColorStop(0.5, `${blue} 0)`);
  grad.addColorStop(1, `${blue} ${0.16 * fade})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, CORRIDOR_Y, VW, h);
  ctx.restore();
}

/**
 * Nova flash: a white bloom over everything as the board wipes.
 * Short and bright, so it marks the biggest single event in the game.
 */
export function drawNova(ctx: CanvasRenderingContext2D, life: number): void {
  if (life <= 0) return;
  const t = life / 0.45;
  ctx.save();
  ctx.globalAlpha = t * t * 0.55;
  ctx.fillStyle = GEM_COLORS[Gem.Amethyst]!;
  ctx.fillRect(0, CORRIDOR_Y, VW, CORRIDOR_BOTTOM - CORRIDOR_Y);
  ctx.restore();
}

/**
 * Active-power readout in the HUD.
 *
 * Timed powers show a draining bar, because "how much longer" is the only
 * question the player has about them. Shields show as pips, because the
 * question there is "how many".
 */
export function drawPowerHud(ctx: CanvasRenderingContext2D, powers: Powers): void {
  let x = VW / 2 - 52;
  const y = HUD_H - 15;

  const bar = (frac: number, color: string, label: string) => {
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x, y, 46, 5);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 46 * frac, 5);
    ctx.fillStyle = HUD_DIM;
    ctx.font = '700 8px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label, x, y - 4);
    x += 54;
  };

  if (powers.chrono > 0) bar(Math.min(1, powers.chrono / 8), GEM_COLORS[Gem.Sapphire]!, 'SLOW');
  if (powers.lodestone > 0) bar(Math.min(1, powers.lodestone / 12), GEM_COLORS[Gem.Topaz]!, 'MAG');

  for (let i = 0; i < powers.shields; i++) {
    ctx.fillStyle = GEM_COLORS[Gem.Emerald]!;
    ctx.beginPath();
    ctx.arc(x + 4, y + 2, 4, 0, Math.PI * 2);
    ctx.fill();
    x += 12;
  }
}

/** Banner naming the power that just fired, so its effect is attributable. */
export function drawPowerBanner(ctx: CanvasRenderingContext2D, powers: Powers): void {
  if (powers.lastLife <= 0 || !powers.lastName) return;
  const t = Math.min(1, powers.lastLife / 1.4);

  ctx.save();
  ctx.globalAlpha = t;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  // Rises as it fades, which reads as "this happened" rather than "this is".
  ctx.fillText(powers.lastName, VW / 2, CORRIDOR_Y + 46 - (1 - t) * 14);
  ctx.restore();
}

/** Small colour key mapping gem to power, shown only on the title screen. */
export const POWER_LEGEND: ReadonlyArray<[Gem, string]> = [
  [Gem.Ruby, 'laser'],
  [Gem.Sapphire, 'slow-mo'],
  [Gem.Emerald, 'shield'],
  [Gem.Topaz, 'magnet'],
  [Gem.Amethyst, 'nova'],
];
