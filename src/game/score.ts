/**
 * Scoring.
 *
 * Two jobs. First, make chains worth chasing: a 3-chain must be worth far
 * more than three separate matches, or the gold CHAIN markers are a lie.
 * Second, make surviving matter, so the game stays a flying game with a board
 * attached rather than a board game with flying attached.
 */
import type { ChainLink } from './board';

/** Points per gem cleared, before multipliers. */
const PER_GEM = 40;
/** Points for passing a pipe. Deliberately meaningful on its own. */
export const PIPE_POINTS = 50;

export interface ScoreEvent {
  points: number;
  /** Chain length that produced it, for the floating number's styling. */
  chain: number;
}

/**
 * Score one resolution.
 *
 * Link n is worth n times the base rate, so a 3-chain of four gems each pays
 * 4*(1+2+3) = 24 gem-units against 12 for three separate matches. The gap has
 * to be wide: chasing a chain means flying somewhere specific, which costs
 * risk, and the payout is what makes that trade honest.
 */
export function scoreLinks(links: readonly ChainLink[]): ScoreEvent {
  let points = 0;
  for (const link of links) {
    points += link.cleared.length * PER_GEM * link.index;
  }
  // Whole-chain bonus on top, so the difference between a 2-chain and a
  // 4-chain is dramatic rather than incremental.
  if (links.length >= 2) {
    points = Math.round(points * (1 + (links.length - 1) * 0.35));
  }
  return { points, chain: links.length };
}

/** Floating score popups, so points are attributable to the act that earned them. */
export interface Popup {
  x: number;
  y: number;
  text: string;
  life: number;
  chain: number;
  active: boolean;
}

export class Popups {
  items: Popup[] = [];

  spawn(x: number, y: number, text: string, chain = 0): void {
    const slot = this.items.find((p) => !p.active);
    if (slot) {
      slot.x = x;
      slot.y = y;
      slot.text = text;
      slot.life = 1;
      slot.chain = chain;
      slot.active = true;
    } else {
      this.items.push({ x, y, text, life: 1, chain, active: true });
    }
  }

  step(dt: number): void {
    for (const p of this.items) {
      if (!p.active) continue;
      p.life -= dt * 1.1;
      p.y -= dt * 42;
      if (p.life <= 0) p.active = false;
    }
  }

  clear(): void {
    for (const p of this.items) p.active = false;
  }
}
