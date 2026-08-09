/**
 * Fixed-timestep game loop with an accumulator and interpolated rendering.
 *
 * The simulation advances in constant DT slices regardless of display refresh
 * rate, which keeps physics identical on a 60 Hz laptop and a 144 Hz monitor.
 * That determinism is what later buys us seeded daily runs and replays.
 *
 * Render receives `alpha`, the fractional progress toward the next step, so
 * drawing can interpolate between the previous and current state instead of
 * juddering on frames that fall between simulation steps.
 */
import { DT, MAX_FRAME_TIME } from '../game/config';

export type StepFn = (dt: number) => void;
export type RenderFn = (alpha: number) => void;

export function startLoop(step: StepFn, render: RenderFn): () => void {
  let last = performance.now() / 1000;
  let accumulator = 0;
  let running = true;

  function frame(nowMs: number) {
    if (!running) return;
    requestAnimationFrame(frame);

    const now = nowMs / 1000;
    // Clamping prevents the spiral of death: a long stall (backgrounded tab,
    // GC pause) would otherwise queue hundreds of steps, which take longer to
    // run than the stall itself, producing an ever-growing backlog.
    accumulator += Math.min(now - last, MAX_FRAME_TIME);
    last = now;

    while (accumulator >= DT) {
      step(DT);
      accumulator -= DT;
    }

    render(accumulator / DT);
  }

  requestAnimationFrame(frame);
  return () => {
    running = false;
  };
}
