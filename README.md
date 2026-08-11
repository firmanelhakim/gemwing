# Gemwing

A one-input arcade flyer where your altitude is your puzzle input.

Fly a corridor with one finger. The height you're at when you grab a gem decides which
column it drops into on a live match-3 board below. Match to earn powers that change how
you fly.

[Play it →](https://d.el.web.id/gemwing/). Works on phone and desktop, no install.

![Gemwing](public/share.png)

---

## The idea

Flappy Bird and Candy Crush are near-opposites: twitch versus deliberation, one button
versus precise pointing, stateless versus state-is-everything. A naive fusion fails
because match-3 planning wants thinking time that Flappy never grants.

So the design looks for the single mechanic where **flying *is* matching**. The corridor
is split into six horizontal bands, one per board column, and collecting a gem drops it
into the column matching the band you were in. You place gems by *being somewhere*. Risk
stays entirely in the flying, which is where Flappy's risk belongs; the board is a
reward-shaping layer that can never kill you.

[DESIGN.md](DESIGN.md) has the full reasoning, including the first design that didn't work
and why.

## Running it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # -> dist/
npm run share      # regenerate the link-preview card, see share/README.md
npm test           # 140 tests
```

No engine, no asset pipeline, no accounts. TypeScript + Vite + Canvas 2D. Every visual is
drawn procedurally with Canvas paths and every sound is synthesised with WebAudio, so the
whole game is ~14 kB gzipped and has nothing to load.

Controls: tap or click to flap. Space/W/↑ also work; the on-screen speaker toggles sound.
That's the entire input surface. Powers fire automatically, because adding a "use power"
button would break the one-button constraint the design is built on.

Want to reskin it? There are no asset files to swap, since every visual is a Canvas path
and every sound is synthesised on the fly. [CUSTOMISING.md](CUSTOMISING.md) covers where
the colours, shapes, and sounds live, and what to do if you'd rather use image and audio
files after all.

## Deploying it

`dist/` is plain static files, so any web host will serve them. There's also a `deploy.sh`
for publishing to a server you have shell access to:

```bash
cp deploy.env.example deploy.env   # then edit it
./deploy.sh
```

Nothing about a particular server is baked into the repo. `deploy.env` is gitignored, and
the same values can come from the environment instead if you'd rather not keep a file. If
you serve from a domain root rather than a subdirectory, set `BASE_PATH=/`.

The script publishes by building into a staging directory and swapping it into place,
rather than copying over the live one. That removes stale content-hashed bundles, which a
plain copy never does, and means nobody can load a page whose bundle isn't there yet.

## What's interesting in here

**Tuning is measured rather than eyeballed.** The design decisions that mattered were
settled by running headless simulations before writing the feature, and the resulting
numbers are encoded as test assertions rather than left in a comment. A later change that
would undo the design fails the build instead of quietly shipping. Three examples:

- *The colour ramp starts at 4, not 3.* At three colours a simulated player doing nothing
  deliberate matched on 60% of gems, so the opening thirty seconds, the part that teaches
  what the game rewards, taught that nothing in particular is rewarded.
- *Corridor targets are thresholded.* Marking every scoring column lit 2.26 of 6 bands on
  94% of gems. That's wallpaper, and the rational response to wallpaper is to fly at the
  nearest patch, which is exactly what playtest reported. Marking only 4+ clears gives
  roughly one target at a time.
- *The pickup zone is an ellipse.* A symmetric 28px pickup radius against a 78px band
  meant the window usually sat *inside* one band, so the game's central premise was false
  on two gems in three. Widening only the vertical axis (horizontal reach stays at contact
  distance, so pickups still read as touches) took that from 32.6% to 70.5%.

Colour is never the only channel. Each gem has a distinct silhouette as well as a colour.
The band markers use shape too, because the green/gold pair they'd otherwise rely on
collapses to a 1.43:1 contrast under simulated deuteranopia. That's asserted in
`accessibility.test.ts` so a re-theme can't silently regress it.

The match-3 core is pure. `board.ts` takes a state and returns a new one with no canvas or
timing dependency, which is what makes the trickiest logic unit-testable. It's also what
lets `preview.ts` speculatively evaluate all six columns each frame a gem is caught, using
an isolated RNG so speculation never consumes the run's randomness.

Determinism runs through the whole thing: fixed 120 Hz timestep with an accumulator and
interpolated rendering, seeded PRNG, and a separate effects RNG so particle counts can't
perturb the simulation. That's what makes the daily seed a fair comparison rather than a
coincidence.

## Layout

```
src/
  main.ts      wiring + state machine
  core/        loop, seeded RNG, input, WebAudio synthesis
  game/        simulation — bird, terrain, gems, board, preview, powers, scoring
  render/      canvas setup, palette, and one drawer per subsystem
```

`game/` never imports from `render/`. The simulation doesn't know it's being watched.

## Licence

MIT, see [LICENSE](LICENSE).

## Status

Playable and deployed. Remaining work is a performance pass on real phone hardware and
playtest feedback on the corridor markers. [DESIGN.md §8](DESIGN.md#8-risks) lists the
risks that are still open.
