# Share card

The 1200x630 image link previews render when the game is posted anywhere.

## Regenerating

```bash
npm run share
```

Opens a page that runs the simulation, picks a frame, and composes the card.
Click "Download share.png", then save the file into `public/`. Vite copies that
directory to the root of `dist/`, which is where the `og:image` URL in
`index.html` points.

The script passes `--base=/` because the game is normally served from a
subdirectory, and with the configured base the dev server answers on
`/gemwing/share/` while `/share/` 404s. The override only affects this one
command; `npm run build` still emits subdirectory-relative asset paths.

Regenerate whenever the palette, the gem silhouettes, or the bird change. The
card is drawn with the game's own render functions, so it stays accurate to
whatever the code currently does, but only as of the last time it was
generated.

## How it works

`sim.ts` runs a headless game with a fixed seed and a crude autopilot, scoring
every frame on how well it shows the mechanic: a gem mid-arc between the
corridor and the board, band markers lit, a pipe close enough to read as
danger. `card.ts` replays to the winning frame, draws it with the real render
code, and composes it into the landscape card beside the title text.

The seed is fixed, so the same code always produces the same image. At the time
of writing the search settles on t=19.41s: a gem 46% of the way down its arc
into column 1, two pipes on screen, and four columns marked as scoring.

`sim.ts` is deliberately free of canvas calls so it can be tested in Node.
`sim.test.ts` asserts the things that would actually break: the bird survives
the search, the chosen frame really does have a gem mid-arc and a marked
column, and the replay lands on the same state that was scored.

## Why the og:image URL is absolute

Scrapers resolve relative `og:image` paths against their own host, not the
page, so a relative path silently 404s and the preview falls back to blank.
That makes the deploy origin in `index.html` the one place a URL has to be
hardcoded. If you deploy elsewhere, change it there.
