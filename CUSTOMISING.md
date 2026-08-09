# Customising Gemwing

There are no asset files to replace. No PNGs, no sprite sheets, no `.wav`
or `.mp3`. Every visual is drawn with Canvas 2D path commands and every sound is
synthesised with WebAudio oscillators at the moment it plays. The entire game is ~14 kB
gzipped and loads nothing at runtime.

That is a deliberate constraint rather than an oversight, but it does mean customising
works differently than you might expect. You edit code, not files. The upside is that
everything is parametric: you can change the bird's proportions, the gem silhouettes, or
the musical key without opening an image editor.

This guide covers the two paths:

- **[Recolouring and retuning](#part-1-recolour-and-retune)** — the easy path. One file
  for colours, one for sounds. No drawing knowledge needed.
- **[Redrawing shapes](#part-2-redraw-the-shapes)** — the path to take if you want a
  different bird or different gems.
- **[Using image and audio files instead](#part-3-if-you-really-want-image-and-audio-files)**
  — possible, with trade-offs. Read this before committing to it.

Throughout: after any change, run `npm test`. Several customisations are guarded by tests
that will tell you if you've broken something the design depends on.

---

## Part 1: Recolour and retune

### Colours

Everything lives in `src/render/palette.ts`. This is the one file to open if you want a
different look and nothing else. Sky, hills, pipes, bird, HUD, and board colours are all
named constants.

```ts
export const SKY_TOP = '#141033';      // top of the sky gradient
export const SKY_HORIZON = '#e08a4c';  // warm band at the horizon
export const PIPE_BODY = '#2f8f6f';
export const BIRD_BODY = '#ffd166';
```

Gem colours are the one exception. They live in `src/render/draw-gems.ts` because each
gem needs a body colour *and* a matching highlight:

```ts
export const GEM_COLORS = { [Gem.Ruby]: '#ff4d6d', ... };
const GEM_HILITE     = { [Gem.Ruby]: '#ff9fb2', ... };  // lighter version of the same hue
```

Keep the highlight a lighter, slightly desaturated version of the body colour. It's drawn
as a clipped wedge in the upper-left corner to suggest a facet; if it isn't clearly
lighter, gems flatten into blobs.

#### Two colour rules the tests enforce

**Colour is never the only channel carrying information.** Roughly 1 in 12 men have some
form of colour vision deficiency, and this game leans hard on colour matching. Two
protections exist, and both are asserted in `src/render/accessibility.test.ts`:

1. Each gem has a distinct silhouette as well as a distinct colour (diamond, hexagon,
   teardrop, rotated square, triangle). If you recolour gems, you can pick any palette you
   like, but don't make two gems the same shape.
2. The band markers use shape, not just hue. The green/gold pair used for
   normal-versus-chain targets collapses to a 1.43:1 contrast ratio under simulated
   deuteranopia, effectively the same colour. So chain markers are drawn with a *segmented*
   tab and a doubled border, and the colours are a redundant second channel.

If you change `BAND_MARK` / `BAND_MARK_STRONG` in `palette.ts`, the accessibility test will
re-check them. One test asserts the two are *not* distinguishable under deuteranopia. If
your new palette makes them separable, that test fails, which is a prompt to decide whether
the shape channel is still needed rather than an error.

### Sounds

Everything lives in `src/core/audio.ts`. Each sound is a method, and each method is a
few oscillator calls. To change the flap sound, edit `flap()`:

```ts
flap(): void {
  this.noise(0.09, 0.13, 900);   // duration, gain, lowpass cutoff Hz
}
```

Two building blocks are available:

| Helper | Use for | Parameters |
|---|---|---|
| `tone(freq, dur, type, gain, slide)` | anything pitched | Hz, seconds, `'sine' \| 'triangle' \| 'sawtooth' \| 'square'`, 0–1, Hz to bend by |
| `noise(dur, gain, freq)` | impacts, whooshes | seconds, 0–1, lowpass cutoff in Hz |

Rough character guide: `sine` is soft and round, `triangle` is bright but still gentle,
`sawtooth` is harsh and electric, `square` is retro and buzzy. A negative `slide` bends the
pitch down (see `laser()`), a positive one bends up (see `shield()`).

#### Changing the musical key

The `LADDER` array at the top of the file is a minor pentatonic scale in Hz, rooted at
A3. Chain links walk up it, one step per link, so a 4-chain is audibly a phrase with a
destination. To transpose, multiply every value by a ratio: `* 1.5` for a perfect fifth up,
`* 0.5` for an octave down.

If you want a different *scale*, stay pentatonic. The reason is in the file's header
comment: every subset of a pentatonic scale is consonant, so the game can play any
combination of these notes in any order at any overlap and it never sounds wrong. A major
or minor scale will eventually collide on a semitone and read as a mistake, which, mid-run,
the player will blame on themselves rather than on the music.

#### Overall volume

`this.master.gain.value = 0.34` in `unlock()`, and the same value in `setEnabled()`. Change
both or muting will restore the wrong level.

---

## Part 2: Redraw the shapes

### The coordinate system you're drawing in

Before changing any drawing code, know this: the game renders at a fixed virtual
resolution of 450 × 800 and is letterboxed to fit whatever screen it's on. Device pixel
ratio is baked into the canvas transform in `src/render/canvas.ts`.

The practical consequence: every coordinate you write is in virtual pixels, and you never
need to think about device size, retina displays, or scaling. A shape drawn at `(100, 200)`
is at the same relative place on every device.

### The bird

In `src/render/draw-bird.ts` the whole bird is about 40 lines: body ellipse, clipped
underside shade, wing, beak, eye.

Everything is drawn relative to `BIRD_R` (13, from `config.ts`) at the origin, because the
function has already applied `translate` / `rotate` / `scale` for position, tilt, and
squash. So:

- Draw around `(0, 0)`, not around the bird's screen position.
- Scale sizes by `BIRD_R` rather than hardcoding pixels, so changing the hitbox radius in
  `config.ts` keeps the art proportional.
- `+x` is forward (the beak is at `BIRD_R * 1.75`), `+y` is down.

**Keep the art roughly matched to `BIRD_R`.** Collision is a circle of that radius, so art
much larger than it produces deaths that look like near-misses, and art much smaller
produces the opposite. Both read as the game cheating.

Two effects are driven by simulation state and worth preserving. `bird.squash` spikes to 1
on flap and decays, driving squash-and-stretch, which is doing a lot of the work in making
a tap feel like it had force behind it. `bird.wingPhase` advances after each tap, so the
wing beats once and rests.

### The gems

`src/render/draw-gems.ts`, in `shapePath()`. Each gem is one `case` in a switch that traces
a path around `(x, y)` with radius `r`. The caller handles fill, highlight, and stroke, so
your case only needs to describe the outline:

```ts
case Gem.Ruby:                    // diamond
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.8, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.8, y);
  ctx.closePath();
  break;
```

Rules for new shapes:

- **Stay inside radius `r`.** Board cells are 42px and gems are drawn at `CELL/2 - 5`.
  Overflowing makes adjacent gems touch and the board turn to mush.
- Keep silhouettes distinct at ~16px. They're read peripherally, at speed, sometimes
  while dodging a pipe. Detail that only resolves on close inspection is wasted.
- Don't use colour to distinguish two similar shapes; see the accessibility rule above.
- The same function draws gems in the world, on the board, and on the title screen, so
  test at all three sizes.

### The logo / wordmark

`src/render/screens.ts`, in `drawTitle()`:

```ts
text(ctx, 'GEMWING', VW / 2, cy + 96, '800 46px system-ui, -apple-system, sans-serif', HUD_TEXT);
drawGem(ctx, Gem.Amethyst, VW / 2, cy + 46, 15 + Math.sin(opts.pulse * 2) * 1.6);
```

The wordmark is live text plus a pulsing gem. The pulse exists so the title screen isn't
dead while waiting, because a fully static title reads as a game that hasn't loaded. Change
the string, the font stack, or swap `Gem.Amethyst` for another gem.

For a *drawn* logo, replace both lines with your own path drawing. Keep it inside roughly
340px wide so it fits the 450px virtual width with margins.

**On custom fonts:** the game currently uses `system-ui`, which loads instantly and needs no
network request. A web font is a download that can leave your title screen blank until
it arrives. If you add one, load it with `font-display: swap` in `index.html` and accept a
brief fallback flash.

### Pipes and background

- `src/render/draw-pipes.ts`: body gradient, lip geometry (`LIP_H`, `LIP_OVER`).
  `PIPE_W = 62` is in `config.ts` and is used for collision, so change it there, not here.
- `src/render/background.ts`: procedural parallax hills. `hillHeight()` is the silhouette
  function; change its sine terms for a different skyline.
- `src/render/particles.ts`: the burst effect. Pool is 220 slots; particles are drawn as
  simple filled shapes.

### The browser tab title and page background

In `index.html`, the `<title>` and the `background: #05060f` on `html, body` (the letterbox
colour around the game area).

---

## Part 3: If you really want image and audio files

You can. It's a legitimate choice if you have an artist or want a specific illustrated look
that paths can't reach. But understand what you're trading, because the no-assets decision
is what several other things rest on.

**What you lose:**

- **Instant load.** Right now there is nothing to wait for. Add images and you need loading
  states, and you need to decide what the game shows while waiting.
- **Resolution independence.** Paths are sharp at any DPR. A raster sprite needs @2x and @3x
  variants, or it blurs on modern phones.
- **The size.** 14 kB gzipped total. A handful of sprites will multiply that.
- **Parametric effects.** Squash-and-stretch, the gem facet highlight, and the marker pulse
  are computed per frame from simulation state. With a sprite you either pre-render every
  frame or drop the effect.
- **Audio autoplay handling.** The current audio defers `AudioContext` creation to the first
  tap because browsers refuse to start audio outside a user gesture. Audio files need the
  same treatment *plus* a decode step.

**How to do it anyway:**

For images, create a `public/` directory at the repo root (Vite serves it as-is; there
isn't one yet, since nothing needed it) and load before the loop starts:

```ts
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

const birdSprite = await loadImage('/gemwing/bird.png');
```

Note the `/gemwing/` prefix. The game is served from a subdirectory, so asset
URLs need it. That path comes from `BASE_PATH` in `deploy.env` (see
`deploy.env.example`), defaulting to `/gemwing/` in `vite.config.ts`. If you
deploy somewhere else, change it there and your asset paths follow.

Then in `drawBird()`, replace the path drawing with a `drawImage` call, keeping the
existing `translate`/`rotate`/`scale`, which is what preserves tilt and squash:

```ts
ctx.drawImage(birdSprite, -BIRD_R * 1.3, -BIRD_R * 1.3, BIRD_R * 2.6, BIRD_R * 2.6);
```

Export sprites at 3× the virtual size (so ~78px for a 26px bird) so they stay sharp on
high-DPR phones.

For audio, decode once at startup and keep the buffer, rather than decoding per play:

```ts
const res = await fetch('/gemwing/flap.mp3');
const buf = await ctx.decodeAudioData(await res.arrayBuffer());
// then per play:
const src = ctx.createBufferSource();
src.buffer = buf;
src.connect(this.master);   // keep routing through master so mute still works
src.start();
```

**Route everything through `this.master`.** The mute button works by setting that one gain
node to zero; a sound connected directly to `ctx.destination` will keep playing when muted.

A middle path is to keep the synthesised audio and only replace the
visuals, or vice versa. The two systems are independent, and the audio is where the
no-assets approach pays off most: the pentatonic chain ladder is hard to
replicate with fixed samples, because it needs an arbitrary number of pitches in sequence.

---

## Testing your changes

```bash
npm run dev        # http://localhost:5173, hot reload
npm test           # 132 tests
npm run build      # typecheck + production build
```

**Tests that will catch customisation mistakes:**

| Test file | Guards |
|---|---|
| `render/accessibility.test.ts` | marker colours stay distinguishable without hue |
| `render/draw-controls.test.ts` | on-screen controls stay on screen, big enough to tap, and don't overlap |
| `game/gems.test.ts` | pickup geometry still gives the player a real choice of band |
| `game/preview.test.ts` | corridor markers don't flood the screen |

These aren't style checks. Each encodes a measurement that a design decision rests on. If
one fails after your change, read its comment before adjusting the assertion; the number is
usually there because eyeballing it went wrong once.

Note that `tsconfig.json` has `noUnusedLocals` and `noUnusedParameters` enabled, so a
leftover import from a half-finished change will fail the build rather than pass silently.

### Checking your work on a phone

The game is phone-primary (450 × 800 portrait). Test there, not just in a desktop browser.
Peripheral readability of gems and band markers is very different on a 6-inch screen, and
it's the thing most likely to break when you change shapes or colours.

```bash
npm run dev -- --host    # then open the network URL on your phone
```

---

## Quick reference

| I want to change… | File |
|---|---|
| Sky, hill, pipe, bird, HUD, board colours | `src/render/palette.ts` |
| Gem colours | `src/render/draw-gems.ts` (`GEM_COLORS`, `GEM_HILITE`) |
| Gem shapes | `src/render/draw-gems.ts` (`shapePath`) |
| Bird art | `src/render/draw-bird.ts` |
| Bird size / physics | `src/game/config.ts` |
| All sounds | `src/core/audio.ts` |
| Musical key | `src/core/audio.ts` (`LADDER`) |
| Master volume | `src/core/audio.ts` (`unlock` and `setEnabled`, both) |
| Logo / wordmark / title text | `src/render/screens.ts` (`drawTitle`) |
| Death screen | `src/render/screens.ts` (`drawDeath`) |
| Pipe art | `src/render/draw-pipes.ts` |
| Background hills | `src/render/background.ts` |
| Particle bursts | `src/render/particles.ts` |
| Corridor band markers | `src/render/draw-board.ts` (`drawBandTargets`) |
| Layout, difficulty, tuning | `src/game/config.ts` |
| Browser tab title, page background | `index.html` |
| Deploy path | `deploy.env` (`BASE_PATH`, `DEPLOY_DEST`, `DEPLOY_URL`) |

---

## What not to change without reading first

These carry design decisions that were settled by measurement, and the reasoning is in the
comment above each one. Changing them is fine, but read the comment, because the obvious
adjustment has usually already been tried:

- **`PICKUP_RY`** (`game/gems.ts`) — the pickup zone is an ellipse, and the vertical radius
  is pinned between two constraints. Too small and altitude stops picking the column; too
  large and you can't decline a gem in a tight gap.
- **`MARKER_MIN_CLEARS`** (`game/preview.ts`) — lowering it floods the corridor with
  markers, which playtest reported as "following an arrow".
- **`TIERS[0].colors`** (`game/config.ts`) — the colour count starts at 4, not 3, because at
  3 the opening minute taught players that nothing in particular is rewarded.
- **`BAND_H` / `BAND_COUNT`** (`game/config.ts`) — band height is measured against pickup
  reach. Changing one without the other breaks the central mechanic.

See [DESIGN.md](DESIGN.md) for the full reasoning behind each.
