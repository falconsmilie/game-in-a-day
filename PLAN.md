# Plink, Plink, Boom: build plan

Four milestones, each on its own branch, each ending at a gate where Shane plays the build and decides. The agent ticks boxes, fills in gate reports and keeps the logs at the bottom up to date. Rules for working are in `AGENTS.md`; the design is in `SPEC.md`.

## Status

| # | Milestone | Branch | State |
|---|---|---|---|
| 1 | Scaffold and core toy | `m1-core-toy` | Not started |
| 2 | Meta loop and content | `m2-meta-content` | Not started |
| 3 | Feel and look | `m3-feel-look` | Not started |
| 4 | Balance, performance, ship | `m4-ship` | Not started |

States: Not started, In progress, At gate, Changes requested, Accepted.

---

## Milestone 1: scaffold and core toy

**Goal:** one 45-second run with zero upgrades that can be judged for fun. No skill tree, no save, no Core.

### Tasks

- [ ] Scaffold Vite, TypeScript (strict) and Phaser with the pinned versions and every npm script from `AGENTS.md`. Add Biome config and `.gitignore`.
- [ ] `src/rules`: `rng.ts`, `balance.ts`, `crystals.ts` (Common, Dense, Volatile), `format.ts`, and `run.ts` with the full step from SPEC section 4: spawning, pulse, damage, Volatile blasts through the cascade queue, shard pieces and magnet, combo, timer, time-up sweep.
- [ ] Unit tests for the rules: pulse timing, overlap hit test, shatter drops and piece counts, blast cascade, combo growth and reset, magnet collection, 50% sweep at time-up, run length, and identical results for the same seed and inputs.
- [ ] Boot scene that draws every texture in code. Game config at 1280x720, scaled to fit.
- [ ] Run scene: field, cursor ring, pulse ring, crystals, shard pieces, all pooled. HUD strip with shards, combo and the timer bar.
- [ ] Results overlay with shards, crystals shattered and best combo. Space or Enter starts a new run in under 2 seconds.
- [ ] First-pass feedback, enough to judge the toy: hit flash, shatter particles, light screen shake, and three sounds (hit, shatter, collect).
- [ ] Debug hook (`getState`, `setSeed`, `setTimeScale`, `startRun`, `endRun`) and a tuning panel for pulse interval, damage and radius, spawn rate, field cap, magnet radius, combo window and shake.
- [ ] Smoke test: the build boots, a scripted pointer path plays 10 seconds, run shards are above 0, no console or page errors, and a screenshot is saved.

### Acceptance criteria

- `npm run verify` passes (`sim` may be a stub that exits 0 in this milestone).
- A run lasts 45 s of game time, within 0.1 s.
- The determinism test passes.
- Nothing under `src/rules` imports Phaser or touches the DOM.

### Gate A: Shane decides

- Is a run with zero upgrades fun for 45 seconds?
- Does the first crystal shatter within about 2 seconds?
- Can you always tell where the pulse is and what it hit?
- Does restarting feel instant?

Feedback comes back as tuning-panel values ("Copy as JSON") plus notes. If the toy is not fun, it gets fixed here before any other work.

### Gate A report

_Agent fills this in, then stops._

- Built:
- How to run:
- `npm run verify` result:
- Measured (first-run shards from a bot run, frame time if available):
- Known issues:
- Worth looking at while playing:

---

## Milestone 2: meta loop and content

**Goal:** the whole game is playable from Title to Win with placeholder polish.

### Tasks

- [ ] Game state, `save.ts` with validation, and "Reset progress".
- [ ] `upgrades.ts` with all 20 upgrades and Core Breaker, `cost()`, requirements and tree positions. `stats.ts` deriving player stats from levels. Unit tests for costs and for every derived stat.
- [ ] Every upgrade effect in `run.ts`: crit, Chain Lightning, Shockwave, Volatile Seeds, Giant Pulse, Gilded crystals and Overtime, Drones, Deep Veins kinds, Shard Value and Rich Veins, Momentum, Extra Time, Dense Field, Magnet. One unit test per effect.
- [ ] Tree scene per SPEC section 5: layout from data, four node states, tooltips, buy, hold to repeat, "Go again".
- [ ] Title scene, the Results to Tree to Run flow, and the pause overlay with settings.
- [ ] The Core per SPEC section 6, and the Win scene with "New game" and "Keep playing".
- [ ] `tools/sim.ts`: a bot that steers toward the densest cluster, a greedy buyer, a table of shards and purchases per run, runs to win, and `--assert` for the targets in SPEC section 10. Include weak and strong bot settings.
- [ ] Remaining debug hook calls (`grant`, `setLevel`).
- [ ] Smoke tests: buy an upgrade and see the stat change; the save survives a reload; a forced Core break reaches the Win screen.

### Acceptance criteria

- `npm run verify` passes.
- The simulation finishes the game. At this stage a win between run 12 and run 24 is acceptable.
- Every upgrade has a passing unit test that shows its effect.
- A corrupt save starts a fresh game without an error.

### Gate B: Shane decides

- Over five or six runs, does each run feel stronger than the last?
- Is the tree readable? Is it obvious what to buy and why?
- Does any upgrade feel useless or mandatory?
- Is the Core fight clear?

### Gate B report

_Agent fills this in, then stops._

- Built:
- Simulation summary (runs to win for weak, typical and strong bots; any run with nothing affordable):
- `npm run verify` result:
- Known issues:
- Worth looking at while playing:

---

## Milestone 3: feel and look

**Goal:** the game looks and sounds finished. Expect two or three feedback rounds at this gate.

### Tasks

- [ ] Every row of the feel list in SPEC section 8, with the shared rules under it.
- [ ] Final crystal textures, glow sprites and palette from SPEC section 7.
- [ ] Camera bloom with the WebGL guard, tied to the Quality setting.
- [ ] Fonts through Fontsource. HUD, Results, Tree, Title, Win and pause screens laid out and styled.
- [ ] Full ZzFX sound set, the combo pitch ramp, sound throttling, mute.
- [ ] Screen shake setting. Compact number formatting everywhere.
- [ ] Feel values added to the tuning panel: shake sizes, particle counts, flash and squash timings, ring timings, volumes.
- [ ] Screenshots of Title, an early run, a late run, Tree and Win saved to `artifacts/` by the smoke tests.

### Acceptance criteria

- `npm run verify` passes.
- The gate report maps every feel-list row to the file that implements it.
- With Quality set to Low, or on the Canvas fallback, the game still runs with no errors.

### Gate C: Shane decides

- Does a 10-second clip look good?
- Is anything too loud, too busy or too shaky?
- Is every screen readable at a glance?

### Gate C report

_Agent fills this in, then stops._

- Feel list coverage (row, file):
- `npm run verify` result:
- Known issues:
- Worth looking at while playing:

---

## Milestone 4: balance, performance, ship

**Goal:** tuned, fast, and ready to host as static files.

### Tasks

- [ ] Tune `balance.ts` with `npm run sim` until every target in SPEC section 10 passes for weak, typical and strong bots. Turn on `--assert` in `verify`. Update the numbers in `SPEC.md`.
- [ ] Worst-case performance scene through the debug hook (54 crystals, 400 pieces, 600 particles). Record frame times. Add the automatic switch to Low quality.
- [ ] Check that nothing allocates in the hot paths. Fix what the profile shows.
- [ ] Run the smoke tests in Chromium, Firefox and WebKit. Check touch input.
- [ ] Production build with a relative base path so `dist/` works from a subfolder. Confirm the tuning panel is not in the bundle.
- [ ] `README.md`: how to play, how to run, how to build, how to host `dist/` on a static host.
- [ ] Report the bundle size.

### Acceptance criteria

- `npm run verify` passes in all three browser engines, with `sim -- --assert`.
- `dist/` runs when served from a subfolder.
- The production bundle contains no Tweakpane code.

### Gate D: Shane decides

- Full playthrough from a fresh save to the Win screen.
- Sign-off, then Shane deploys. The agent prepares `dist/` and instructions and does not publish anything.

### Gate D report

_Agent fills this in, then stops._

- Final balance (runs to win for weak, typical and strong bots):
- Performance (worst-case frame times, bundle size):
- Browser results:
- `npm run verify` result:
- Known issues:

---

## If we fall behind

Cut in this order, logging each cut below: Drones, Giant Pulse, Overtime, Chain Lightning visuals (keep the effect, draw a plain line), Title screen polish.

Never cut: the feel list for hit, shatter and collect; saving; the Core and the Win screen.

## Decision log

| Date | Decision | Why |
|---|---|---|
| 2026-12-22 | Abstract neon crystals; hover with auto-pulse; finite game with an ending | Agreed during planning |
| 2026-12-22 | Development by a CLI agent in a local git repo, with human gates per milestone | Agreed during planning |

## Questions for Shane

_None yet._
