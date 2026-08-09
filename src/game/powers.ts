/**
 * Powers: the reward loop that pays off aiming.
 *
 * Powers fire automatically the moment they're earned. That is not laziness:
 * the entire design rests on one input. A "use power" button would be a second
 * input, and the fusion's central constraint is that flying and playing the
 * board are the same act.
 *
 * Every power alters FLYING, never the board. The board is where you earn;
 * the corridor is where you spend. A power that only cleared gems would be a
 * number going up somewhere the player isn't looking.
 */
import { Gem } from './board';

export const enum Power {
  None = 0,
  /** Ruby: vaporises pipes ahead. */
  Laser = 1,
  /** Sapphire: slows the world. */
  Chrono = 2,
  /** Emerald: survive one crash. */
  Aegis = 3,
  /** Topaz: pulls gems toward the bird. */
  Lodestone = 4,
  /** Amethyst: clears the whole board for points. */
  Nova = 5,
}

export const POWER_OF_GEM: Record<number, Power> = {
  [Gem.Ruby]: Power.Laser,
  [Gem.Sapphire]: Power.Chrono,
  [Gem.Emerald]: Power.Aegis,
  [Gem.Topaz]: Power.Lodestone,
  [Gem.Amethyst]: Power.Nova,
};

export const POWER_NAME: Record<number, string> = {
  [Power.Laser]: 'LASER',
  [Power.Chrono]: 'SLOW-MO',
  [Power.Aegis]: 'SHIELD',
  [Power.Lodestone]: 'MAGNET',
  [Power.Nova]: 'NOVA',
};

/** Base durations in seconds. A match of 5+ doubles these. */
const CHRONO_TIME = 4;
const LODESTONE_TIME = 6;
/** How far ahead the laser reaches, in world pixels. */
export const LASER_RANGE = 520;
/** Pull radius while the magnet is up. */
export const MAGNET_RADIUS = 165;

export interface PowerEvent {
  power: Power;
  /** True when earned from a group of 5+, which doubles the effect. */
  strong: boolean;
}

export class Powers {
  /** Seconds remaining on each timed power. */
  chrono = 0;
  lodestone = 0;
  /** Aegis is a charge, not a timer. It waits until you need it. */
  shields = 0;
  /** Set for one step when a laser fires, so the caller can cut pipes. */
  laserFired = false;
  laserFlash = 0;
  /** Set for one step when nova fires. */
  novaFired = false;

  /** Most recent power name, for the HUD banner. */
  lastName = '';
  lastLife = 0;

  reset(): void {
    this.chrono = 0;
    this.lodestone = 0;
    this.shields = 0;
    this.laserFired = false;
    this.laserFlash = 0;
    this.novaFired = false;
    this.lastName = '';
    this.lastLife = 0;
  }

  /**
   * Award a power. Groups of 4 grant it; groups of 5+ grant a doubled version.
   * Groups of 3, the common case, deliberately grant nothing, so powers stay
   * a reward for aiming well rather than a constant drip.
   */
  award(gem: Gem, groupSize: number): PowerEvent | null {
    if (groupSize < 4) return null;

    const power = POWER_OF_GEM[gem] ?? Power.None;
    if (power === Power.None) return null;

    const strong = groupSize >= 5;
    const mult = strong ? 2 : 1;

    switch (power) {
      case Power.Laser:
        this.laserFired = true;
        this.laserFlash = 0.3;
        break;
      case Power.Chrono:
        // Refresh rather than stack, so a lucky streak can't trivialise a run.
        this.chrono = Math.max(this.chrono, CHRONO_TIME * mult);
        break;
      case Power.Aegis:
        this.shields = Math.min(3, this.shields + 1);
        break;
      case Power.Lodestone:
        this.lodestone = Math.max(this.lodestone, LODESTONE_TIME * mult);
        break;
      case Power.Nova:
        this.novaFired = true;
        break;
    }

    this.lastName = POWER_NAME[power] ?? '';
    this.lastLife = 1.4;

    return { power, strong };
  }

  step(dt: number): void {
    // Timed powers tick in REAL time, not slowed time. Otherwise chrono would
    // extend itself and the slow-motion would overstay its welcome.
    if (this.chrono > 0) this.chrono = Math.max(0, this.chrono - dt);
    if (this.lodestone > 0) this.lodestone = Math.max(0, this.lodestone - dt);
    if (this.laserFlash > 0) this.laserFlash = Math.max(0, this.laserFlash - dt);
    if (this.lastLife > 0) this.lastLife = Math.max(0, this.lastLife - dt);
    this.laserFired = false;
    this.novaFired = false;
  }

  /** World time scale. Chrono is the only thing that slows the sim. */
  timeScale(): number {
    return this.chrono > 0 ? 0.45 : 1;
  }

  /** Consume a shield. Returns true if a crash was survived. */
  absorb(): boolean {
    if (this.shields <= 0) return false;
    this.shields--;
    return true;
  }
}
