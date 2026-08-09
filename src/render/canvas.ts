/**
 * Canvas setup: fits the virtual VW x VH play area into the viewport with
 * letterboxing, and handles device pixel ratio so lines stay crisp on retina
 * displays without the game logic ever knowing about screen size.
 */
import { VW, VH } from '../game/config';

export interface Screen {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** Virtual-pixels-to-CSS-pixels factor. */
  scale: number;
}

export function createScreen(canvas: HTMLCanvasElement): Screen {
  const maybeCtx = canvas.getContext('2d', { alpha: false });
  if (!maybeCtx) throw new Error('2D canvas context unavailable');
  const ctx: CanvasRenderingContext2D = maybeCtx;

  const screen: Screen = { canvas, ctx, scale: 1 };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    // `contain` fit: whichever axis is tighter decides the scale.
    const scale = Math.min(window.innerWidth / VW, window.innerHeight / VH);

    canvas.style.width = `${VW * scale}px`;
    canvas.style.height = `${VH * scale}px`;
    canvas.width = Math.round(VW * scale * dpr);
    canvas.height = Math.round(VH * scale * dpr);

    // Bake the DPR and letterbox scale into the transform so every draw call
    // downstream can work in plain virtual pixels.
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    screen.scale = scale;
  }

  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);

  return screen;
}
