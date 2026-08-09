# Gemwing: Design Document

> `flappycrush` is the local working directory name only. See [Naming & Legal](#naming--legal).

A one-input arcade flyer where your altitude is your puzzle input. Fly a corridor,
collect gems, and the height you're at when you grab one decides which column it drops
into on a live match-3 board. Match to earn powers that change how you fly.

**Pitch:** *Fly with one finger. Aim with your altitude.*

---

## 1. Design rationale

### The problem with mashing these two together

Flappy Bird and Candy Crush are near-opposites:

| | Flappy Bird | Candy Crush |
|---|---|---|
| Time | Real-time, twitch | Turn-based, unlimited thinking |
| Input | One button, no aiming | Precise pointing, deliberate |
| State | Stateless, endless | Board state is everything |
| Failure | Instant death | Run out of moves |
| Skill | Motor control | Pattern reading, planning |

A naive fusion fails because match-3 planning wants thinking time that Flappy never
grants. The design job is to find the single mechanic where **flying *is* matching**.

### Rejected: the gem queue

The first sketch was a 1-D queue: collect a gem, it appends to the tail, three-in-a-row
pops. This is broken. With append-only insertion at one end, a match can only ever form
at the tail, and clearing the tail leaves the remaining gems already adjacent to each
other, so **no new adjacency is ever created**. Cascades are structurally impossible, and
cascades are the entire reason match-3 feels good. The queue reduces to "collect three of
a colour," which is a collectible system wearing a match-3 costume.

### Adopted: altitude-addressed board

The corridor is divided into **6 horizontal bands**. Collecting a gem drops it into the
board column matching the band the bird occupied at pickup. The board is a real match-3
field: gravity, orthogonal matching, cascades.

This is the fusion point. The flight and the puzzle are the same act: you place gems by
being somewhere. It generates the core decision loop, which recurs every few seconds:

> *"I need one more emerald in column 5 to trigger a cascade. Column 5 is the top band.
> The next gap is low. Do I climb into danger, or take the safe gem into column 2 and
> waste it?"*

Risk stays entirely in the flying, where Flappy's risk belongs. The board is a
reward-shaping layer, never a source of death.

---

## 2. Core loop

```
   flap ──► position bird in a band ──► collect gem ──► gem drops into that column
     ▲                                                          │
     │                                                          ▼
     └──── power alters flight ◄──── match / cascade ◄──── board resolves
```

Every 20–40 seconds: difficulty tier increases (scroll speed, gap tightness, gem colour
count). Run ends on collision. Score is banked continuously.

---

## 3. Mechanics

### 3.1 Flight

Standard Flappy physics, tuned for slightly more air time than the original (the player
needs spare attention for the board).

- Constant rightward world scroll; bird is fixed on X.
- Tap → instant upward velocity impulse (set, not add; this is what makes Flappy crisp).
- Gravity accelerates down to a terminal velocity.
- Bird tilt is derived from vertical velocity, smoothed.
- Collision: circle vs. AABB against pipes and ground. Ceiling clamps, does not kill.

### 3.2 Bands

The corridor's vertical extent is split into 6 equal bands, indexed 0 (top) → 5 (bottom).
A persistent column indicator highlights the board column matching the bird's current
band, so the mapping is never something the player has to compute.

**Band targets** *(added at M3.5)*. Showing the mapping turned out not to be enough. The
board was legible, but only *between* pipes. During a gap every bit of attention is on
the gap, so the answer arrived when the player had no capacity to use it. Measured on the
live board, a scoring column exists on 78% of drops at five colours but only 1.79 of six
columns actually score, so blind guessing finds it ~30% of the time while aiming roughly
doubles the match rate. That combination is the worst case: a real skill ceiling that no
player can express, which reads as *"I don't know how to get better."*

So the game runs the search itself and mirrors the answer into the corridor, at the
altitude the player has to reach. That converts "solve a match-3 board, then convert the
answer to an altitude" into "fly to the glowing band", a flying problem, which is the
skill this game is about. Reading the board was never meant to be the hard part.

**Markers are thresholded.** The first version marked every scoring column and lit 2.26
of 6 bands on 94% of gems, half of them bare 3-clears. A signal that frequent is
wallpaper, and the rational response to wallpaper is to fly at the nearest patch, which
is exactly what playtest reported ("it feels like following an arrow"). Note this is a
signal-*density* problem, not a reading one, so showing the same markers only between
pipes would not have fixed it. Marking only 4+ clears or any chain gives 1.05 bands per
gem on 68% of gems: roughly one target at a time, on two gems in three. That's an event,
and an event is something you can decide about, including deciding it isn't worth the
pipe you'd have to dive past.

The board's own column tints are *not* thresholded. Between pipes there's time to read
detail, and there the full picture is useful.

### 3.3 Gems

Gems spawn in pipe gaps and in open runs between pipes. Collecting one launches a flying
sprite that arcs to the top of its target column and settles in.

Five colours, each with a distinct silhouette so colour is never the only channel
(colour-blind safety):

| Gem | Colour | Shape | Power (on match-4+) |
|---|---|---|---|
| Ruby | red | diamond | **Laser** — vaporise the next 3 pipes |
| Sapphire | blue | hexagon | **Chrono** — 4s slow-motion |
| Emerald | green | teardrop | **Aegis** — shield, survive one crash |
| Topaz | yellow | square (rotated) | **Lodestone** — 6s auto-collect magnet |
| Amethyst | purple | triangle | **Nova** — clear the board, big points |

Colour count ramps with difficulty, from 4 at tier 1 to a max of 5. This is the primary
difficulty lever on the puzzle side: more colours means fewer accidental matches. See
[§4](#4-difficulty-curve) for why the ramp starts at 4 rather than 3.

### 3.4 Board

6 columns × 6 rows, docked below the corridor. The board is always full.

- Gems enter at the top of their column and push the whole column down one cell.
  The gem at the bottom is ejected and discarded.
- Match = 3+ orthogonally adjacent, same colour. Detected after every push.
- Cleared cells are refilled from the top; re-check; repeat until stable. Each pass is
  one chain link.
- Board resolution is asynchronous: the world keeps scrolling while it settles. The
  player never waits.

**Why a push-conveyor and not a falling well** *(revised at M2)*

The original design was a standard falling-gem well with an overflow penalty: gems
stacked up, a full column produced inert slag, and a slag-filled board flushed. Three
problems killed it.

It made the board a *second* source of failure pressure, competing with the pipes for the
player's anxiety. Flappy's tension is supposed to live entirely in the flying, and a
puzzle layer that can also punish you splits the player's attention between two threats
so that neither is legible.

It also made the board state history-dependent in a way the player couldn't read at a
glance. A half-empty well says "you have room"; a nearly-full one says "you're in
trouble". Neither tells you *what to aim for*, which is the only question the flight
layer can actually answer.

And it degraded over time. Any well-based board trends toward full, so late-run play
converged on damage control rather than on aiming.

The conveyor fixes all three. A permanently-full board has no overflow state, so it can't
kill and can't accumulate dread; every column is always a legal target; and the state is
uniformly readable at six columns by six rows, always. Death comes only from flying.

**Scoring:**
- Match of 3 → 100 pts per gem
- Match of 4 → 100/gem + spawns that colour's power, charged
- Match of 5+, or a T/L junction → 100/gem + power at double duration
- Chain multiplier: link *n* multiplies that link's score by *n*

### 3.5 Powers

Powers bank as charges (max 3 per colour, displayed in HUD) and fire automatically when
gained. Auto-fire keeps the input to exactly one button. Adding a "use power" button
would break the design's central constraint.

---

## 4. Difficulty curve

| Tier | Trigger | Scroll | Gap | Colours |
|---|---|---|---|---|
| 1 | 0s | 190 px/s | 190 px | 4 |
| 2 | 25s | 215 | 175 | 4 |
| 3 | 55s | 240 | 162 | 5 |
| 4 | 90s | 265 | 152 | 5 |
| 5+ | +40s each | +18 | −6 (floor 130) | 5 |

Difficulty ramps scroll speed and gap size, never randomness. A player who dies should
always be able to name the mistake.

**Four colours is the floor, not three** *(revised at M4)*. The plan opened at three and
ramped. Simulating 45 drops on the live 6×6 board killed that:

| Colours | Blind match rate | Expert match rate | Powers earned (blind / expert) |
|---|---|---|---|
| 3 | 60% | 98% | 14.4 / 44.5 |
| 4 | 37% | 89% | 3.7 / 13.4 |
| 5 | 25% | 68% | 1.5 / 5.4 |

At three colours a player doing nothing deliberate matched on 60% of gems and earned a
power every third one. The opening thirty seconds are what teach the player what the game
rewards, and at three colours they taught that nothing in particular is rewarded, because
aiming and not aiming looked the same. An easy opening is worth having; an opening that
hides the mechanic is not.

### 4.1 Gem reachability

Difficulty must never come from making the *choice* unavailable, only from making it
harder to execute. That constraint turned out to bind on a number nobody would think of
as a difficulty knob: the pickup radius.

A gem sits at a fixed altitude and must be touched. So the set of bands the player can
occupy at pickup is bounded by vertical pickup reach, not by intent. Shipped at a
symmetric 28px, the 56px window sat inside a single 78px band on most gems. Measured over
1674 gems, only 32.6% offered two or more bands the player could actually choose
between. The game's central premise was false two-thirds of the time.

The fix is an elliptical pickup zone: horizontal reach stays at contact distance so a
pickup still reads as a touch, while vertical reach grows to 44px. That takes gems with a
choice to 70.5%. It is capped at 44 by two measured ceilings, the escape lane (declining a
gem must stay possible inside the tightest 130px gap) and throughput (+28% gems collected,
versus +43% at a radius of 52).

One residual is geometric and permanent: erasing every single-band gem would need 53px of
reach, but the escape lane allows at most 51. The two constraints cross, so a gem sitting
dead-centre in a band always has just that band. That's the right place for the trade to
land, because a centred gem unambiguously belongs to its band, so having no choice there
is the least surprising case. All of the above is pinned by assertions in `gems.test.ts`
rather
than left as prose, so a later tuning pass fails the build instead of quietly reverting
the premise.

---

## 5. Feel & juice

Non-negotiable, ~30% of perceived quality:

- Screen shake on crash and on chain ≥ 3, amplitude scaled by chain length.
- Gem pop: radial particle burst in the gem's colour, plus a brief white flash frame.
- Squash-and-stretch on the bird at flap apex.
- **Audio ladder** — each chain link plays a note one scale-degree higher (pentatonic, so
  it can't sound wrong). A 6-chain is an ascending run. This is the single highest-value
  piece of juice in the game.
- Slow-motion pinch (0.15s at 0.35× speed) when a match-5 lands.
- All audio synthesised via WebAudio: no asset files, no loading.

---

## 6. Technical architecture

**Stack:** TypeScript + Vite + Canvas 2D. There is no engine, because the game is small
enough that a framework costs more than it returns and the game loop needs total control.

Fixed timestep simulation at 120 Hz with an accumulator and interpolated rendering.
Determinism gives us seeded daily runs, replays, and reproducible bug reports. All
procedural generation flows from one seeded RNG (mulberry32).

```
src/
  main.ts             wiring + state machine
  core/
    loop.ts           fixed-timestep accumulator
    rng.ts            seeded PRNG + UTC daily seed
    input.ts          tap abstraction (pointer + keyboard), taps carry position
    audio.ts          WebAudio synthesis
  game/
    config.ts         every tunable, one file
    bird.ts           physics + state
    terrain.ts        pipe generation
    gems.ts           world-space gem entities + elliptical pickup
    board.ts          match-3 logic — PURE, no rendering, unit-tested
    preview.ts        speculative column evaluation + marker threshold
    powers.ts         power state machine
    score.ts          scoring + chains
    scores.ts         persisted leaderboards (endless + daily)
    hitstop.ts        impact freeze
  render/
    canvas.ts         DPR handling, letterbox scaling
    palette.ts        colours in one place
    background.ts     procedural parallax
    screens.ts        title + death screens, mode tabs
    draw-controls.ts  on-screen controls + their hit geometry
    draw-*.ts         one drawer per subsystem
    particles.ts
```

Object pooling is per-subsystem (pipes in `terrain.ts`, gems in `gems.ts`, particles in
`particles.ts`) rather than a shared `pool` module, because each has different recycling
rules and a generic pool would have been an abstraction over three things that aren't
alike. Note that pooling means object identity does not distinguish spawns; a recycled
slot is the same object.

`board.ts` is deliberately pure. It takes a board state and returns a new one, with no
canvas or timing dependency. That makes the trickiest logic in the game unit-testable,
which matters for a portfolio piece. `preview.ts` depends on that purity: it evaluates all
six columns speculatively by snapshotting, pushing, and restoring, using an isolated RNG
so speculation never consumes the run's randomness.

**Tuning is measured, not eyeballed.** Several decisions above (colour floor, marker
threshold, pickup radius) came from headless simulations run before the change, and the
resulting numbers are encoded as test assertions rather than left in comments. A later
change that would undo the design fails the build.

**Art:** everything drawn procedurally with Canvas paths. No image assets. The palette is
a dusk/twilight scheme (deep indigo sky to warm amber horizon, silhouetted hills) chosen
so saturated gems pop against it.

---

## 7. Milestones

| # | Goal | Est. | Gate |
|---|---|---|---|
| **0** | **Flight feel.** Bird, gravity, flap, tilt, death, restart. No content. | ½ day | Is tapping alone satisfying? |
| 1 | Pipes + collision + basic score. Now it's Flappy. | ½ day | |
| 2 | Board logic, pure + unit-tested. Headless. | ½ day | Cascades resolve correctly |
| 3 | Bands, gem pickup, drop-to-column, board rendering. **Fusion online.** | 1 day | Does altitude-aiming feel good? |
| 3.5 | Match preview + in-corridor band targets. *Unplanned: M3's gate failed.* | ½ day | Can the player act on the board mid-flight? |
| 4 | Powers, chains, scoring, difficulty tiers. | 1 day | |
| 5 | Juice: particles, shake, audio ladder, slow-mo. | 1 day | |
| 6 | Meta: daily seed, local leaderboard, title/death screens. | ½ day | |
| 7 | Polish: mobile touch, perf pass, accessibility. | ½ day | |

Milestone 0 exists on its own because if the flight isn't good, nothing downstream saves
it. Milestone 3 is the design gate, the first point where the central idea is testable.

M3.5 was not in the plan. The gate at M3 asked whether altitude-aiming feels good, and the
honest answer was "the aiming is real but unreachable": the information needed to aim was
only obtainable by mentally simulating six column pushes at 60fps while dodging pipes.
That's the value of putting a question at a milestone rather than a deliverable: the plan
was wrong in a way that only showed up when the thing was playable.

---

## 8. Risks

1. **Divided attention.** *Materialised, mitigated.* Reading a board while twitch-flying
   did exceed available capacity, exactly as feared, and the original mitigations (column
   indicator, async resolution, small board) were not enough because they all assumed the
   player would look *at the board*. The fix was to stop requiring that: the game solves
   the board and mirrors the answer into the corridor. See [§3.2](#32-bands).
2. **Gem reachability.** *Materialised in an unexpected form.* The anticipated failure
   was gems outside the bird's climb/fall envelope, which the generator does guard. The
   actual failure was subtler and worse: gems were reachable but the *choice of band* was
   not, because pickup reach was narrower than a band. See [§4.1](#41-gem-reachability).
3. **Cascade perf.** *Not yet validated on real hardware.* Pooling is in place from the
   start and the desktop frame budget is comfortable, but the phone pass is outstanding.
4. **Board as noise.** *Open, needs human playtest.* Watched at M3 and again at M3.5.
   Simulation says aiming roughly doubles the match rate, so the skill is there to
   express; whether it *feels* aimed rather than accidental is not something simulation
   can answer.

---

## 9. Naming & Legal

King enforces aggressively on "Candy Crush" and has pursued trademark claims on the
standalone words "Candy" and "Saga." Nintendo-adjacent caution applies to "Flappy" too.

- Ship under an original name. Gemwing is no longer a working title; it's the name.
- All art original and procedurally drawn, with no asset-store or reference sprites.
- Avoid "crush", "candy", "saga", "flappy" in the product name, store copy, and metadata.
- A public URL is metadata. The game was first deployed to `/flappycrush/`, which put
  both franchise names in the single most-shared string about the project, the thing that
  gets pasted into a portfolio or a CV. Renamed to `/gemwing/` before the link was shared
  with anyone. The rule above is easy to honour in the places you think of as "the product"
  and easy to miss in a path that started life as a scratch directory.
- The local directory name is irrelevant and can stay `flappycrush`. Nobody outside the
  machine ever sees it.
