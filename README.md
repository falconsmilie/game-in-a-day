# Plink, Plink, Boom

A short incremental arcade game for desktop browsers. Your cursor sends out a damage pulse. You sweep it through a field of crystals for 45 seconds, collect the shards they drop, spend them on a skill tree, and go again. The game ends when you are strong enough to break the Core inside a single run, which takes about 15 to 20 runs.

It is built with Phaser 4, TypeScript and Vite. There are no image or sound files: every texture is drawn in code and every sound is made with ZzFX. The built game is a folder of static files that makes no network calls of its own.

## How to play

- **Move the mouse** (or drag a finger). The pulse fires by itself around the cursor; there is nothing to click during a run.
- Park the pulse on a crystal until it shatters, then pass close to the shards so they fly to you. Shards still on the floor when time runs out count for half.
- Shatter crystals in quick succession to build a **combo**, which multiplies what each one pays.
- After each run, spend your shards on the **upgrade tree**: click a node to buy a level, or hold the button to keep buying. Hover over a node (or tap it) to see what it does.
- Buy **Core Breaker** in the middle of the tree and the Core appears in every run. Break it before the timer ends to win.

| Key | Does |
|---|---|
| Space or Enter | The main action on every screen: start, continue, go again |
| Esc | Pause. The pause menu has Sound, Quality, Screen shake and Reset progress |
| M | Mute or unmute |

Progress is saved in the browser (`localStorage`) after every purchase and every run. "Reset progress" on the title screen or in the pause menu wipes it.

If the game runs slowly, it switches itself to Low quality once and says so. You can change Quality back in the pause menu.

## Run it locally

You need Node 22.12 or later (20.19 or later also works).

```
npm install
npm run dev
```

Open the address it prints, normally http://localhost:5173. The dev build has a tuning panel at the bottom left (the backquote key hides it) and the debug hook `window.__plinkplinkboom`.

## Build

```
npm run build
```

This typechecks and writes the production build to `dist/`. To look at that build on your own machine:

```
npx vite preview
```

and open http://localhost:4173. Add `?debug=1` to the address for the debug hook; the tuning panel is not in the production build.

## Host it

`dist/` is the whole game: `index.html` and an `assets/` folder, about 1.8 MB on disk and about 0.5 MB to download. Every path inside it is relative, so it works from the root of a site or from any subfolder.

1. Run `npm run build`.
2. Copy **the contents of `dist/`** to the folder of your static host that should serve the game, keeping `index.html` and `assets/` side by side.
3. Open that folder's address in a browser.

That is all any static host needs: GitHub Pages, Netlify, Cloudflare Pages, itch.io (upload a zip with `index.html` at the top level of the zip), an S3 bucket, or a folder on your own web server. There is no server code, no environment variable and no build step on the host.

Things to know:

- **It has to be served over http or https.** Opening `dist/index.html` straight from the disk does not work, because browsers do not load script modules from `file://` addresses.
- **Caching.** The files in `assets/` have a hash in their names, so they can be cached for as long as you like. `index.html` should be cached briefly or not at all, so a new build is picked up.
- **Saves belong to the site's address.** The save is one `localStorage` entry, `plinkplinkboom.save.v1`, per origin. Two copies of the game on the same domain share it, and moving the game to another domain starts players afresh.
- **Size.** The canvas keeps a 16:9 shape and fits itself to the browser window or the frame it is embedded in. It is laid out for 1280x720.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Dev server with the tuning panel |
| `npm run check` | Typecheck, lint and unit tests |
| `npm run sim` | Plays the whole game with three bots over the real rules and checks the balance targets. `-- --assert` fails on a miss; `-- --set spawn.rate=2.5` tries a number without editing a table |
| `npm run build` | Typecheck and production build into `dist/` |
| `npm run bundle` | File sizes of `dist/`, and a check that it holds no tuning-panel code and no path from the site root |
| `npm run smoke` | Builds, then runs the browser tests in Chromium, Firefox and WebKit. Screenshots go to `artifacts/` |
| `npm run verify` | `check`, `sim -- --assert`, `build`, `bundle`, `smoke`. Run before every release |
| `npm run perf` | Frame times of the worst-case scene. `PERF_GPU=1 npm run perf` uses the graphics card and opens a window |
| `npm run profile` | What allocates memory, per frame, in the worst-case scene |

The browser tests need Playwright's browsers once per machine:

```
npx playwright install chromium firefox webkit
```

## Where things are

- `SPEC.md` is the design: rules, numbers, look and feel.
- `PLAN.md` is the build plan, the gate reports and the decision log.
- `AGENTS.md` is the architecture and the working rules.
- `src/rules` holds everything that decides an outcome, with no Phaser and no browser in it; the game, the unit tests and the simulation all call the same `step`.
