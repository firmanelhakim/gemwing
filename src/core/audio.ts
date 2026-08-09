/**
 * Audio: everything synthesised, no files.
 *
 * The design constraint that produced this (no image assets, everything drawn)
 * applies just as well to sound. WebAudio oscillators cost nothing to ship
 * and stay in tune with each other by construction.
 *
 * ## Why a pentatonic ladder
 *
 * Chains are the payoff, and the ear registers a rising pitch as "building"
 * long before the eye finds the chain counter. Each link plays one step up a
 * minor pentatonic scale, so a 4-chain is audibly a phrase with a destination.
 * Pentatonic because every subset of it is consonant: the game can play any
 * combination of these notes in any order at any overlap and it never sounds
 * wrong. A major scale would eventually collide on a semitone and read as a
 * mistake, which, mid-run, the player would blame on themselves.
 */

/** A minor pentatonic run over two octaves, in Hz. Root is A3. */
const LADDER = [
  220.0, 261.63, 293.66, 329.63, 392.0,
  440.0, 523.25, 587.33, 659.25, 783.99,
  880.0, 1046.5,
];

export class Audio {
  private ctx: AudioContext | null = null;
  /** Master gain, so a single mute toggle covers everything. */
  private master: GainNode | null = null;
  private enabled = true;

  /**
   * Browsers refuse to start audio outside a user gesture, so construction is
   * deferred to the first tap rather than attempted at load. Calling this
   * repeatedly is safe and cheap.
   */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext ?? (window as unknown as {
        webkitAudioContext?: typeof AudioContext;
      }).webkitAudioContext;
      if (!Ctor) return;

      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.34;
      this.master.connect(this.ctx.destination);
    } catch {
      // Audio is a garnish. If it can't start, the game still plays.
      this.ctx = null;
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.34 : 0;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * One synthesised note.
   *
   * Every envelope ends in an explicit ramp to near-silence. Stopping an
   * oscillator at full amplitude produces a click, which at this note density
   * would turn into a constant tick under the music.
   */
  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    slide = 0,
  ): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.enabled) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide !== 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    }

    // Fast attack, exponential decay: a pluck, not a pad. Long attacks would
    // smear the feedback away from the input that caused it.
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** Short filtered noise, for impacts that shouldn't have a pitch. */
  private noise(dur: number, gain: number, freq: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.enabled) return;

    const t = ctx.currentTime;
    const frames = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      // Decaying white noise. Math.random is fine here: noise is noise, and
      // it never feeds back into simulation state.
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;

    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(master);
    src.start(t);
  }

  flap(): void {
    this.noise(0.09, 0.13, 900);
  }

  /**
   * Pitch tracks gem colour, so the ear learns the palette alongside the eye
   * and colour-blind players get a second channel for free. `gem` is the Gem
   * enum value, which is 1-based; Empty never reaches here.
   */
  pickup(gem: number): void {
    this.tone(LADDER[5 + ((gem - 1) % 5)]!, 0.1, 'triangle', 0.16);
  }

  pipe(): void {
    this.tone(330, 0.07, 'sine', 0.09);
  }

  /**
   * One chain link. `index` is 1-based, so link 1 is the root and each
   * subsequent link climbs a step.
   */
  match(index: number, size: number): void {
    const note = LADDER[Math.min(LADDER.length - 1, index + 2)]!;
    this.tone(note, 0.22, 'triangle', 0.19);
    // A fifth above, only for big groups. The harmony itself signals that the
    // group was large enough to earn a power.
    if (size >= 4) this.tone(note * 1.5, 0.26, 'sine', 0.12);
  }

  power(): void {
    this.tone(392, 0.3, 'sawtooth', 0.1, 500);
    this.tone(587.33, 0.34, 'triangle', 0.12);
  }

  laser(): void {
    this.tone(1200, 0.22, 'sawtooth', 0.11, -900);
    this.noise(0.2, 0.1, 2400);
  }

  nova(): void {
    // Arpeggiate the top of the ladder. Scheduled all at once rather than via
    // timers, so the flourish stays tight regardless of frame timing.
    for (let i = 0; i < 5; i++) {
      const ctx = this.ctx;
      if (!ctx) return;
      const f = LADDER[LADDER.length - 5 + i]!;
      // Hand-rolled delay: schedule directly on the audio clock.
      this.scheduled(f, 0.3, 'triangle', 0.14, i * 0.055);
    }
    this.noise(0.5, 0.12, 1200);
  }

  shield(): void {
    this.tone(180, 0.35, 'sine', 0.2, 260);
    this.noise(0.25, 0.14, 700);
  }

  chrono(): void {
    this.tone(520, 0.5, 'sine', 0.13, -260);
  }

  death(): void {
    this.tone(300, 0.6, 'sawtooth', 0.16, -230);
    this.noise(0.35, 0.16, 500);
  }

  /** Like tone(), but offset on the audio clock rather than the frame clock. */
  private scheduled(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    delay: number,
  ): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.enabled) return;

    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}
