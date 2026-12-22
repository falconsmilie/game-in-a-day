# Plink, Plink, Boom: agent instructions

Plink, Plink, Boom is a short incremental arcade game for desktop browsers, built in one day. You are the implementer. Shane playtests and decides at the gates.

This file is read by Codex CLI, and by Claude Code 2.1.277 or later as long as the repo has no `CLAUDE.md`. Do not add a `CLAUDE.md` unless its first line is `@AGENTS.md`. Keep this file under 32 KiB.

## Read first, every session

1. `SPEC.md`: what the game is. The design source of truth.
2. `PLAN.md`: what to build now, the acceptance criteria, and the gates.
3. `node_modules/phaser/skills/phaser4-core/SKILL.md`, before writing any Phaser code.

## How to work

- Work on one milestone at a time, in the order of its task list in `PLAN.md`. Tick each box when its task is done and committed.
- **Stop at every gate.** When a milestone's acceptance criteria pass, fill in its gate report in `PLAN.md`, commit, and stop. Do not start the next milestone until Shane says so.
- If the spec is unclear and a wrong guess would be expensive to undo, write the question under "Questions for Shane" in `PLAN.md` and stop. Otherwise decide, record it in the Decision log, and keep going.
- If you change a rule or a number in a way the spec does not describe, update `SPEC.md` in the same commit.
- You cannot judge fun or looks. Do not claim the game "feels good". Report what you built and what you measured.

## Stack

Pin these exact versions in `package.json` (current on 2026-12-22). If one breaks install or typecheck, step down to the nearest working version of the same package and log it in the Decision log. Do not swap in a different package.

| Package | Version | Use |
|---|---|---|
| `phaser` | 4.3.0 | Game framework |
| `zzfx` | 1.4.0 | Procedural sound effects |
| `tweakpane` | 4.0.5 | Dev-only tuning panel |
| `@fontsource/rajdhani` | 5.3.1 | Heading font |
| `@fontsource/jetbrains-mono` | 5.3.1 | Number font |
| `vite` | 8.4.5 | Dev server and build |
| `typescript` | 7.1.2 | Strict mode |
| `vitest` | 5.1.2 | Unit tests |
| `@playwright/test` | 1.66.1 | Smoke tests |
| `@biomejs/biome` | 2.6.11 | Lint and format |
| `tsx` | 4.23.16 | Runs `tools/sim.ts` |

Node 22.12 or later (20.19 or later also works).

No other dependencies without asking. `zzfx` ships no type declarations: add `src/types/zzfx.d.ts` for `zzfx`, `ZZFX` and `ZZFXSound`.

## Commands

Create these npm scripts in milestone 1 and keep them working.

| Command | Does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run check` | `tsc --noEmit`, Biome, and unit tests |
| `npm run sim` | Balance simulation over the real rules. `npm run sim -- --assert` fails when a target in SPEC section 10 is missed |
| `npm run build` | Typecheck and production build into `dist/` |
| `npm run smoke` | Builds, serves the build, runs the Playwright smoke tests, saves screenshots to `artifacts/` |
| `npm run verify` | `check`, `sim` (with `--assert` from milestone 4), `build`, `smoke`. Run before every gate |

## Repository layout

```
index.html
src/
  main.ts          Game config and scene list
  rules/           Pure TypeScript. No Phaser, no DOM, no Math.random, no Date
    balance.ts     Every tunable number
    crystals.ts    Crystal kinds
    upgrades.ts    Upgrade table, cost(), requirements, tree positions
    stats.ts       Upgrade levels -> derived player stats
    run.ts         Run state and step(): spawn, pulse, damage, cascades, shards, combo, timer
    rng.ts         Seeded random number generator
    save.ts        Serialise, validate, migrate
    format.ts      Number formatting
  scenes/          Boot, Title, Run, Results, Tree, Win
  view/            Pools, generated textures, particles, HUD
  audio/sfx.ts     ZzFX wrappers
  debug/           Debug hook and tuning panel
  types/           Local type declarations
tools/sim.ts       Headless balance simulation
tests/             Vitest unit tests for src/rules
e2e/               Playwright smoke tests
```

## Architecture rules

1. **Rules are pure.** Everything that decides an outcome lives in `src/rules` and imports nothing from Phaser or the browser. Scenes read state and draw it.
2. **One step function.** `run.ts` exposes a run state and `step(state, dtSeconds, input)`, where input is the pointer position. `step` mutates the state and returns the events of that step (pulse, hit, crit, shatter, blast, arc, collect, combo, gilded spawn, time warning, time-up, Core hit, Core break). The Run scene turns events into sprites, particles and sounds.
3. **Same rules everywhere.** The game, the unit tests and `tools/sim.ts` all call the same `step`. The simulation supplies a bot for the pointer.
4. **Deterministic.** All randomness comes from the seeded generator in the run state. The same seed and the same inputs give the same result. Clamp `dt` to 1/30 s in the game; the simulation uses a fixed 1/60 s.
5. **Data, not code.** Crystals, upgrades and every number are tables in `src/rules`. Adding an upgrade level or a crystal kind should not need a scene change.
6. **One game state.** Bank, upgrade levels, stats and settings live in a single object that `save.ts` serialises.
7. **Debug code stays out of production.** Load the tuning panel with a dynamic import in dev only. The debug hook is active in dev, and in production only with `?debug=1`.

## Phaser 4 rules

The package ships its own agent guides, checked against 4.3.0, in `node_modules/phaser/skills/`. Read the guide for a subsystem before you first use it: `scenes`, `scale-and-responsive`, `input-keyboard-mouse-touch`, `graphics-and-shapes`, `groups-and-containers`, `particles`, `tweens`, `time-and-timers`, `text-and-bitmaptext`, `cameras`, `filters-and-postfx`. The types in `node_modules/phaser/types/phaser.d.ts` are the final authority.

When those guides and your memory disagree, the guides win. Do not copy Phaser 3 snippets. Known traps:

- `import Phaser from 'phaser'`.
- `preFX`, `postFX` and pipelines do not exist. Effects are filters: call `enableFilters()` first, then use `filters.internal` or `filters.external`.
- Bloom is an action, not a filter: `Phaser.Actions.AddEffectBloom(this.cameras.main, config)`. Switch it for the Quality setting through the returned `parallelFilters.active`.
- Filters and bloom need WebGL, and `Phaser.AUTO` can fall back to Canvas. Guard them with `this.renderer.type === Phaser.WEBGL`.
- `setTintFill` only logs an error. For the white hit flash use `setTint(color)` with `setTintMode(Phaser.TintModes.FILL)`.
- `Phaser.Math.PI2` and `Phaser.Geom.Point` are gone. `Phaser.Math.TAU` is 2 pi. Use `Phaser.Math.Vector2`.
- Use event constants such as `Phaser.Input.Events.POINTER_MOVE`, not strings.
- Remove listeners you added to long-lived emitters (`scale`, `game.events`, `registry`) on the scene's `SHUTDOWN` event.
- The layout is 1280x720 (`balance.field`). The canvas is that times the render scale (SPEC section 3, `src/view/display.ts`), so `this.scale.width` and `this.scale.height` are canvas pixels, not layout sizes. Position from `balance.field`, divide `pointer.x` and `pointer.y` by `renderScale()` to get a game position, and call `fitScene(this)` at the end of every scene's `create`.
- Draw generated textures at `TEXTURE_SCALE` and show them at `SPRITE_SCALE` (`src/view/textures.ts`).

## Performance rules

- Budget and caps are in SPEC section 13.
- Pool crystals, shard pieces, damage numbers and rings. Reuse particle emitters with bursts.
- Generate all textures once in the Boot scene.
- No object, array or closure allocation inside `update` or `step` hot paths.
- Pause the game when the tab is hidden.

## Code style

- TypeScript strict. No `any`; no non-null assertions without a comment.
- Small modules, named exports, no default exports except scenes if Phaser needs them.
- Comments explain why, not what. No commented-out code.
- Biome decides formatting. Do not hand-format.

## Tests

- Every rule and every upgrade effect has a unit test against `src/rules`.
- Smoke tests drive the real build through `window.__plinkplinkboom` and fail on any console error or page error.
- If headless Chromium cannot create a WebGL context, launch it with `--use-angle=swiftshader --enable-unsafe-swiftshader`.
- A task is done when its code is committed, `npm run check` passes, and its box in `PLAN.md` is ticked.

## Git

- One branch per milestone, named in `PLAN.md`. Shane merges to `main` after the gate.
- Commit after each task, only when `npm run check` passes. Imperative subject lines under 72 characters.
- Do not commit to `main`, force-push, rewrite history, or push to any remote unless Shane asks.
- Do not commit `node_modules/`, `dist/` or `artifacts/`.

## Never

- Never deploy or publish anything. Shipping is Shane's call.
- Never add analytics, network calls or third-party scripts.
- Never weaken or delete a failing test to get a green run. Fix the cause, or stop and report.
- Never use artwork, characters or names from existing games.
