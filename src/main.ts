/**
 * Milestone 6: meta.
 *
 * Two modes. Endless is a fresh seed each run. Daily derives its seed from the
 * date, so everyone in the world flies the same corridor and draws the same
 * gems. That only holds because every source of run randomness goes through
 * the seeded Rng. The effects RNG added in M5 is separate for exactly this
 * reason: how many sparks were drawn must not change what happens next.
 */
import { startLoop } from './core/loop';
import { Input, hit, type Tap } from './core/input';
import { Rng, dailySeed } from './core/rng';
import { Audio } from './core/audio';
import { createScreen } from './render/canvas';
import { drawBackground } from './render/background';
import { drawBird } from './render/draw-bird';
import { drawPipes } from './render/draw-pipes';
import { drawGem, GEM_COLORS } from './render/draw-gems';
import { BoardView, drawBandTargets } from './render/draw-board';
import { Particles } from './render/particles';
import { drawTitle, drawDeath, ENDLESS_TAB, DAILY_TAB } from './render/screens';
import { drawMuteButton, MUTE_BTN, HUD_STAT_RIGHT } from './render/draw-controls';
import {
  drawLaser,
  drawMagnet,
  drawShields,
  drawChrono,
  drawNova,
  drawPowerHud,
  drawPowerBanner,
} from './render/draw-powers';
import { Bird } from './game/bird';
import { Terrain, FLOOR_Y } from './game/terrain';
import { GemField, flyingPos, drawY, GEM_R } from './game/gems';
import { Board, Gem, MATCHABLE, type ChainLink } from './game/board';
import { previewColumns, type ColumnPreview } from './game/preview';
import { Powers, Power, LASER_RANGE, MAGNET_RADIUS } from './game/powers';
import { HitStop, chainPinch } from './game/hitstop';
import { scoreLinks, Popups, PIPE_POINTS } from './game/score';
import { Scores, browserStore } from './game/scores';
import {
  VW,
  VH,
  CORRIDOR_Y,
  CORRIDOR_BOTTOM,
  BAND_COUNT,
  BAND_H,
  BOARD_ROWS,
  BOARD_COLS,
  BOARD_X,
  BOARD_Y,
  CELL,
  BIRD_X,
  BIRD_R,
  PIPE_W,
  DEATH_HANG,
  SHAKE_DECAY,
  tierAt,
} from './game/config';
import { HUD_TEXT, HUD_DIM, BAND_HILITE, BAND_LINE } from './render/palette';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const screen = createScreen(canvas);
const ctx = screen.ctx;
const input = new Input(canvas);

const bird = new Bird();
const board = new Board(BOARD_ROWS, BOARD_COLS);
const view = new BoardView();
const powers = new Powers();
const popups = new Popups();
const particles = new Particles();
const hitstop = new HitStop();
const audio = new Audio();
const scores = new Scores(browserStore);
let rng = new Rng(1);
let terrain = new Terrain(rng);
let gems = new GemField(rng);

/** Daily mode, remembered between visits. Today's seed, recomputed per run. */
let daily = browserStore.get('gemwing.daily') === '1';
let today = dailySeed();
/** Rank the last run placed at, for the death screen. 0 means it didn't. */
let lastRank = 0;

/**
 * Effects RNG, kept separate from the run's RNG.
 *
 * Particle spray must not consume the simulation's randomness, or the number
 * of sparks drawn would change the terrain that follows, and the whole point
 * of seeding is that it doesn't.
 */
const fx = new Rng(0x5eed);
const frand = () => fx.next();

/**
 * Reduced-motion honours the OS setting. Shake and hit-stop are the two things
 * here that can trigger vestibular symptoms, so both are gated on it; sound,
 * particles and colour are not affected.
 */
const reducedMotion =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

type Phase = 'ready' | 'flying' | 'dying' | 'dead';
let phase: Phase = 'ready';

let scrollX = 0;
let elapsed = 0;
let score = 0;
let deathTimer = 0;
let shake = 0;
/** Chain feedback: the last link count worth showing, and its fade. */
let chainShown = 0;
let chainLife = 0;
/** Nova bloom, and the brief invulnerability flash after a shield absorbs. */
let novaLife = 0;
let saveLife = 0;
/** Best chain reached this run, reported on the death screen. */
let bestChain = 0;

/**
 * Match preview for the gem currently approaching, and the gem it was computed
 * for. Recomputed only when the target gem changes or the board changes; a
 * full preview is 6 speculative pushes with cascade resolution, which is far
 * too expensive to run every frame.
 */
let previews: ColumnPreview[] | null = null;
let previewGem: Gem = Gem.Empty;
let previewDirty = true;
/** Drives the breathing pulse on band targets. */
let pulse = 0;

/**
 * Refill source for the board. Reads the current tier so the colour ramp
 * applies to refilled gems too, not just collected ones. Otherwise the board
 * would stay easy while the corridor got harder.
 */
const gemSource = (): Gem => {
  const colors = tierAt(elapsed).colors;
  return MATCHABLE[rng.int(0, colors - 1)]!;
};

/**
 * Deterministic source for speculative pushes.
 *
 * Preview must not consume the real RNG. Doing so would make the board's
 * future depend on how many previews happened to run, destroying determinism
 * and any hope of seeded replays. Each trial column also gets an identical
 * replay, so columns are compared fairly rather than one getting luckier
 * refill gems than another.
 */
const previewSource = () => {
  const colors = tierAt(elapsed).colors;
  const local = new Rng(0x9e3779b9);
  return (): Gem => MATCHABLE[local.int(0, colors - 1)]!;
};

/**
 * Start a fresh run.
 *
 * In daily mode the seed is the date, so the corridor, the gem colours and
 * their placement are identical for everyone, and identical on a replay,
 * which is what lets a player learn a specific day's run.
 *
 * The seed is re-read from the clock every reset rather than cached at load,
 * so a session left open overnight rolls to the new day instead of serving
 * yesterday's puzzle indefinitely.
 */
function reset() {
  today = dailySeed();
  bird.reset();
  rng = new Rng(daily ? today : (Math.random() * 0xffffffff) >>> 0);
  terrain = new Terrain(rng);
  gems = new GemField(rng);
  board.clear();
  board.seed(gemSource);
  view.clearAnims();
  powers.reset();
  popups.clear();
  particles.clear();
  hitstop.clear();
  phase = 'ready';
  elapsed = 0;
  score = 0;
  deathTimer = 0;
  shake = 0;
  chainShown = 0;
  chainLife = 0;
  novaLife = 0;
  saveLife = 0;
  bestChain = 0;
  previews = null;
  previewGem = Gem.Empty;
  previewDirty = true;
}

/** Screen shake, suppressed entirely under reduced-motion. */
function kick(amount: number) {
  if (reducedMotion) return;
  shake = Math.max(shake, Math.min(1, amount));
}

/** Time pinch, likewise suppressed. */
function pinch(duration: number, depth?: number) {
  if (reducedMotion || duration <= 0) return;
  hitstop.hit(duration, depth);
}

function die() {
  bird.alive = false;
  phase = 'dying';
  deathTimer = DEATH_HANG;
  kick(1);
  // A hard pinch on death: the crash is the one moment the player most wants
  // a beat to see what happened.
  pinch(0.22, 0.05);
  audio.death();
  particles.burst(BIRD_X, bird.y, 26, '#ffd166', frand, { speed: 210, life: 0.7, size: 3.2 });

  lastRank = scores.record(
    { score, time: elapsed, chain: bestChain, day: today },
    daily ? today : null,
  );
}

/** Gap bounds near a world X, so gems can be placed inside pipe gaps. */
function gapAt(x: number): [number, number] | null {
  for (const p of terrain.pipes) {
    if (!p.active) continue;
    if (x > p.x - 40 && x < p.x + PIPE_W + 40) return [p.gapY, p.gapH];
  }
  return null;
}

/**
 * Handle one resolution: flashes, score, powers, feedback.
 *
 * Shared by ordinary pushes and by nova, so a nova cascade pays and awards
 * exactly like any other chain rather than being a special case that quietly
 * behaves differently.
 *
 * `before` is the board state prior to the first clear. Flashes are drawn
 * from it so each cell shows the colour it actually held, not whatever
 * refilled into that slot afterwards.
 */
function applyLinks(links: readonly ChainLink[], before: Gem[]) {
  if (links.length === 0) return;

  let stateBefore = before;
  for (const link of links) {
    const snap = stateBefore;
    view.flash(link.cleared, (c) => snap[c.row * BOARD_COLS + c.col] ?? Gem.Empty);

    // A spark burst per cleared cell, in that cell's own colour, so a big
    // clear is visibly bigger rather than just a larger number.
    for (const c of link.cleared) {
      const gem = snap[c.row * BOARD_COLS + c.col] ?? Gem.Empty;
      if (gem === Gem.Empty) continue;
      particles.burst(
        BOARD_X + c.col * CELL + CELL / 2,
        BOARD_Y + c.row * CELL + CELL / 2,
        3,
        GEM_COLORS[gem] ?? '#fff',
        frand,
        { speed: 95, life: 0.42, size: 2.4, gravity: 260 },
      );
    }

    audio.match(link.index, link.largestGroup);
    stateBefore = board.snapshot();

    // Powers come from the largest connected group in the link. Using the
    // largest rather than the total means a 4-group earns while four scattered
    // 3-groups don't. The reward tracks precision, not volume.
    const evt = powers.award(link.largestGroupGem, link.largestGroup);
    if (evt) firePower(evt.power);
  }

  const gained = scoreLinks(links);
  score += gained.points;

  const chain = links.length;
  bestChain = Math.max(bestChain, chain);
  popups.spawn(
    BOARD_X + BOARD_COLS * CELL * 0.5,
    BOARD_Y - 22,
    `+${gained.points}`,
    chain,
  );

  if (chain >= 2) {
    chainShown = chain;
    chainLife = 1.1;
    kick(0.25 + chain * 0.12);
    // The pinch is what makes a 4-chain feel bigger than a 2-chain, as opposed
    // to merely scoring more.
    pinch(chainPinch(chain));
  }
}

/** Powers fire the instant they're earned. There is no second input. */
function firePower(power: Power) {
  audio.power();

  if (power === Power.Laser) {
    const n = terrain.vaporize(LASER_RANGE);
    if (n > 0) {
      score += n * PIPE_POINTS;
      popups.spawn(BIRD_X + 90, bird.y - 26, `+${n * PIPE_POINTS}`);
    }
    audio.laser();
    particles.jet(BIRD_X, bird.y, 22, 0, 0.35, GEM_COLORS[Gem.Ruby]!, frand, 460);
    kick(0.55);
    pinch(0.09, 0.2);
  } else if (power === Power.Nova) {
    const before = board.snapshot();
    const res = board.sweep(gemSource);
    view.flash(res.cleared, (c) => before[c.row * BOARD_COLS + c.col] ?? Gem.Empty);
    score += res.cleared.length * 60;
    popups.spawn(BOARD_X + BOARD_COLS * CELL * 0.5, BOARD_Y + 40, `+${res.cleared.length * 60}`);
    novaLife = 0.45;
    audio.nova();
    particles.burst(
      BOARD_X + (BOARD_COLS * CELL) / 2,
      BOARD_Y + (BOARD_ROWS * CELL) / 2,
      44,
      GEM_COLORS[Gem.Amethyst]!,
      frand,
      { speed: 300, life: 0.8, size: 3, gravity: 180 },
    );
    kick(0.8);
    pinch(0.2, 0.08);
    previewDirty = true;
    // A nova's own refill can cascade; that pays like any other chain.
    applyLinks(res.links, board.snapshot());
  } else if (power === Power.Chrono) {
    audio.chrono();
  } else if (power === Power.Aegis) {
    particles.burst(BIRD_X, bird.y, 14, GEM_COLORS[Gem.Emerald]!, frand, {
      speed: 120, life: 0.5, size: 2.4, gravity: 0,
    });
  }
}

/**
 * Toggle sound and persist the choice.
 *
 * Shared by the M key and the on-screen speaker, so the two can't drift into
 * disagreeing about what "muted" means or where it's stored.
 */
function toggleMute() {
  const on = !audio.isEnabled();
  audio.setEnabled(on);
  browserStore.set('gemwing.muted', on ? '0' : '1');
}

/** Switch between endless and daily, and restart into the new mode. */
function setDaily(next: boolean) {
  if (next === daily) return;
  daily = next;
  browserStore.set('gemwing.daily', daily ? '1' : '0');
  lastRank = 0;
  reset();
}

/**
 * UI taps, consumed before the game sees them.
 *
 * Returns true if the tap hit a control, in which case it must NOT also flap.
 * Tapping mute and having the bird launch is the kind of thing that reads as a
 * broken button.
 */
function handleUiTap(tap: Tap): boolean {
  // The speaker is live in every phase, including mid-run. Sound is the one
  // setting a player needs to change at a moment they can't pause.
  if (hit(tap, MUTE_BTN.x, MUTE_BTN.y, MUTE_BTN.w, MUTE_BTN.h)) {
    // Muting is itself a gesture, so it's also a valid moment to unlock audio.
    // Otherwise un-muting before the first flap would silently do nothing.
    audio.unlock();
    toggleMute();
    return true;
  }

  // Mode tabs exist only on the title screen. On the death screen a stray tap
  // near where they used to be should retry, which is what the player wants.
  if (phase === 'ready') {
    if (hit(tap, ENDLESS_TAB.x, ENDLESS_TAB.y, ENDLESS_TAB.w, ENDLESS_TAB.h)) {
      setDaily(false);
      return true;
    }
    if (hit(tap, DAILY_TAB.x, DAILY_TAB.y, DAILY_TAB.w, DAILY_TAB.h)) {
      setDaily(true);
      return true;
    }
  }

  return false;
}

function step(dt: number) {
  const tap = input.consume();
  const tapped = tap !== null && !handleUiTap(tap);
  const tier = tierAt(elapsed);

  // View animations, particles and power timers run on REAL time. Slow-motion
  // is meant to give the player more thinking time in the corridor, not to
  // stretch the feedback or let chrono extend itself.
  view.step(dt);
  popups.step(dt);
  powers.step(dt);
  particles.step(dt);
  hitstop.step(dt);
  pulse += dt;
  if (chainLife > 0) chainLife -= dt;
  if (novaLife > 0) novaLife = Math.max(0, novaLife - dt);
  if (saveLife > 0) saveLife = Math.max(0, saveLife - dt);

  if (phase === 'ready') {
    if (tapped) {
      // Browsers only allow audio to start inside a user gesture, so this is
      // the first opportunity in the whole program.
      audio.unlock();
      phase = 'flying';
      bird.flap();
      audio.flap();
    }
    bird.prevY = bird.y;
    scrollX += tier.scroll * 0.35 * dt;
    return;
  }

  if (phase === 'flying') {
    if (tapped) {
      bird.flap();
      audio.flap();
      particles.jet(BIRD_X - 6, bird.y + 6, 3, Math.PI * 0.75, 0.9, '#fff3d0', frand, 90);
    }

    // Everything in the world advances on scaled time, including gravity, so
    // chrono and hit-stop both slow the physics rather than just the scenery.
    const wdt = dt * powers.timeScale() * hitstop.scale();

    elapsed += wdt;
    scrollX += tier.scroll * wdt;

    bird.step(wdt);
    terrain.step(wdt, tier.scroll, tier);
    gems.step(wdt, tier.scroll, tier, gapAt);

    if (powers.lodestone > 0) gems.attract(bird.y, MAGNET_RADIUS, wdt);

    const passed = terrain.collectPassed();
    if (passed > 0) {
      score += passed * PIPE_POINTS;
      audio.pipe();
    }

    // Pickup commits the column immediately; the arc is only feedback.
    for (const f of gems.collect(bird.y)) {
      previewDirty = true;
      audio.pickup(f.gem);
      particles.burst(BIRD_X, bird.y, 5, GEM_COLORS[f.gem] ?? '#fff', frand, {
        speed: 110, life: 0.35, size: 2.2, gravity: 120,
      });
    }

    // Arcs that landed this step push into the board.
    for (const f of gems.collectLanded()) {
      const before = board.snapshot();
      const res = board.push(f.col, f.gem, gemSource);
      previewDirty = true;

      // The pushed gem always lands in the top cell of its column.
      view.pop(0, f.col, BOARD_COLS);
      applyLinks(res.links, before);
    }

    if (terrain.collides(bird.y)) {
      if (powers.absorb()) {
        // Surviving has to move the bird clear of what it hit, or the very
        // next step re-collides and the shield is spent for nothing.
        terrain.vaporize(PIPE_W + 40);
        bird.y = Math.min(bird.y, FLOOR_Y - BIRD_R - 30);
        bird.vy = -260;
        saveLife = 0.6;
        audio.shield();
        particles.burst(BIRD_X, bird.y, 20, GEM_COLORS[Gem.Emerald]!, frand, {
          speed: 240, life: 0.55, size: 3, gravity: 200,
        });
        kick(0.7);
        pinch(0.16, 0.1);
      } else {
        bird.y = Math.min(bird.y, FLOOR_Y - BIRD_R);
        die();
      }
    }

    // Refresh the preview when the approaching gem or the board changed.
    const next = gems.upcoming();
    if (next && (previewDirty || next.gem !== previewGem)) {
      previews = previewColumns(board, next.gem, previewSource);
      previewGem = next.gem;
      previewDirty = false;
    } else if (!next) {
      previews = null;
      previewGem = Gem.Empty;
    }
    return;
  }

  if (phase === 'dying') {
    shake = Math.max(0, shake - SHAKE_DECAY * dt);
    deathTimer -= dt;
    if (deathTimer <= 0) phase = 'dead';
    return;
  }

  if (phase === 'dead' && tapped) reset();
}

function drawBands(activeBand: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, CORRIDOR_Y, VW, CORRIDOR_BOTTOM - CORRIDOR_Y);
  ctx.clip();

  for (let i = 0; i < BAND_COUNT; i++) {
    const y = CORRIDOR_Y + i * BAND_H;
    if (i === activeBand) {
      ctx.fillStyle = BAND_HILITE;
      ctx.fillRect(0, y, VW, BAND_H);
    }
    ctx.strokeStyle = i === activeBand ? BAND_LINE : 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(VW, y + 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWorldGems() {
  for (const g of gems.free) {
    if (!g.active) continue;
    drawGem(ctx, g.gem, g.x, drawY(g), GEM_R, true);
  }
  for (const f of gems.flying) {
    if (!f.active) continue;
    const [x, y] = flyingPos(f);
    // Shrinks as it approaches the board, reading as distance.
    drawGem(ctx, f.gem, x, y, GEM_R * (1 - f.t * 0.25), true);
  }
}

/**
 * Ring around the gem the preview refers to, so the band targets are
 * attributable. Without it the glowing bands are unexplained magic.
 */
function drawPreviewLink() {
  const next = gems.upcoming();
  if (!next || !previews) return;
  const y = drawY(next);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.arc(next.x, y, GEM_R + 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Floating score numbers, coloured by the chain that earned them. */
function drawPopups() {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of popups.items) {
    if (!p.active) continue;
    const t = Math.min(1, p.life);
    ctx.globalAlpha = t;
    ctx.fillStyle = p.chain >= 2 ? GEM_COLORS[Gem.Topaz]! : HUD_TEXT;
    ctx.font = `${p.chain >= 2 ? 800 : 700} ${p.chain >= 2 ? 20 : 16}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

function drawHud() {
  ctx.fillStyle = HUD_TEXT;
  ctx.font = '700 30px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(score), 16, 29);

  ctx.fillStyle = HUD_DIM;
  ctx.font = '500 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  // The bar to beat is the one for the mode being played. Showing an endless
  // best during a daily run would be a target the seed may not even allow.
  //
  // Right edge comes from draw-controls so this can't drift back into the
  // speaker's touch target, which is exactly what it did the first time.
  ctx.fillText(
    `${daily ? 'daily' : 'best'} ${scores.best(daily ? today : null)}  ·  ${elapsed.toFixed(0)}s`,
    HUD_STAT_RIGHT,
    29,
  );

  // No "muted" text: the slashed speaker is the indicator, and a second one
  // would be both redundant and, as first written (bottom-left under the
  // score), nowhere near the control it described.
  drawMuteButton(ctx, audio.isEnabled());
  drawPowerHud(ctx, powers);

  if (chainLife > 0 && chainShown >= 2) {
    const t = Math.min(1, chainLife / 1.1);
    ctx.globalAlpha = t;
    ctx.textAlign = 'center';
    ctx.fillStyle = GEM_COLORS[Gem.Topaz]!;
    ctx.font = '800 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${chainShown}× CHAIN`, VW / 2, CORRIDOR_BOTTOM - 40 - (1 - t) * 24);
    ctx.globalAlpha = 1;
  }

  // "SAVED" after a shield absorbs, otherwise surviving a hit reads as a
  // collision bug rather than a power doing its job.
  if (saveLife > 0) {
    const t = saveLife / 0.6;
    ctx.globalAlpha = t;
    ctx.textAlign = 'center';
    ctx.fillStyle = GEM_COLORS[Gem.Emerald]!;
    ctx.font = '800 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('SAVED', VW / 2, CORRIDOR_Y + 90);
    ctx.globalAlpha = 1;
  }
}

function drawOverlay() {
  if (phase === 'ready') {
    drawTitle(ctx, {
      daily,
      bestEndless: scores.best(null),
      bestDaily: scores.best(today),
      playedToday: scores.playedToday(today),
      pulse,
    });
  } else if (phase === 'dead') {
    drawDeath(ctx, {
      score,
      time: elapsed,
      chain: bestChain,
      rank: lastRank,
      daily,
      top: scores.top(daily ? today : null),
    });
  }
}

function render(alpha: number) {
  const band = bird.band();
  const by = bird.renderY(alpha);

  ctx.save();
  if (shake > 0) {
    const m = shake * shake * 9;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }

  ctx.fillStyle = '#05060f';
  ctx.fillRect(0, 0, VW, VH);

  drawBackground(ctx, scrollX);
  drawBands(band);
  drawBandTargets(ctx, phase === 'flying' ? previews : null, band, pulse);
  drawChrono(ctx, powers);
  drawPipes(ctx, terrain.pipes);
  drawMagnet(ctx, powers, by, pulse);
  drawWorldGems();
  drawPreviewLink();
  drawLaser(ctx, powers, by);
  drawBird(ctx, bird, alpha);
  drawShields(ctx, powers, by);
  // Above the bird and board both. Sparks are the topmost world layer, so
  // they never disappear behind the thing that produced them.
  particles.draw(ctx);
  drawNova(ctx, novaLife);
  view.draw(ctx, board, band, phase === 'flying' ? previews : null);
  drawPopups();
  drawPowerBanner(ctx, powers);
  drawHud();
  drawOverlay();

  ctx.restore();
}

/**
 * Keyboard shortcuts: mute on M, mode switch on D.
 *
 * These are conveniences for desktop, not the only way to reach either
 * setting. Both have on-screen controls, because a phone has no keyboard and
 * a shortcut nobody can press is a feature that doesn't exist. The title
 * screen advertises the taps rather than these keys for the same reason.
 *
 * Mode switching is gated to the title and death screens. Mid-run it would
 * reseed the world under a bird that's already flying, and the run in progress
 * would be scored against a leaderboard it wasn't played on.
 */
audio.setEnabled(browserStore.get('gemwing.muted') !== '1');
addEventListener('keydown', (e) => {
  if (e.key === 'm' || e.key === 'M') {
    toggleMute();
    return;
  }

  if ((e.key === 'd' || e.key === 'D') && (phase === 'ready' || phase === 'dead')) {
    setDaily(!daily);
  }
});

// The first run is seeded before anything renders, so the title screen shows
// today's board rather than the placeholder seed the module was built with.
reset();

startLoop(step, render);
