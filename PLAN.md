# Plink, Plink, Boom: build plan

Four milestones, each on its own branch, each ending at a gate where Shane plays the build and decides. The agent ticks boxes, fills in gate reports and keeps the logs at the bottom up to date. Rules for working are in `AGENTS.md`; the design is in `SPEC.md`.

## Status

| # | Milestone | Branch | State |
|---|---|---|---|
| 1 | Scaffold and core toy | `m1-core-toy` | Accepted |
| 2 | Meta loop and content | `m2-meta-content` | Accepted |
| 3 | Feel and look | `m3-feel-look` | Accepted |
| 4 | Balance, performance, ship | `m4-ship` | At gate |

States: Not started, In progress, At gate, Changes requested, Accepted.

---

## Milestone 1: scaffold and core toy

**Goal:** one 45-second run with zero upgrades that can be judged for fun. No skill tree, no save, no Core.

### Tasks

- [x] Scaffold Vite, TypeScript (strict) and Phaser with the pinned versions and every npm script from `AGENTS.md`. Add Biome config and `.gitignore`.
- [x] `src/rules`: `rng.ts`, `balance.ts`, `crystals.ts` (Common, Dense, Volatile), `format.ts`, and `run.ts` with the full step from SPEC section 4: spawning, pulse, damage, Volatile blasts through the cascade queue, shard pieces and magnet, combo, timer, time-up sweep.
- [x] Unit tests for the rules: pulse timing, overlap hit test, shatter drops and piece counts, blast cascade, combo growth and reset, magnet collection, 50% sweep at time-up, run length, and identical results for the same seed and inputs.
- [x] Boot scene that draws every texture in code. Game config at 1280x720, scaled to fit.
- [x] Run scene: field, cursor ring, pulse ring, crystals, shard pieces, all pooled. HUD strip with shards, combo and the timer bar.
- [x] Results overlay with shards, crystals shattered and best combo. Space or Enter starts a new run in under 2 seconds.
- [x] First-pass feedback, enough to judge the toy: hit flash, shatter particles, light screen shake, and three sounds (hit, shatter, collect).
- [x] Debug hook (`getState`, `setSeed`, `setTimeScale`, `startRun`, `endRun`) and a tuning panel for pulse interval, damage and radius, spawn rate, field cap, magnet radius, combo window and shake.
- [x] Smoke test: the build boots, a scripted pointer path plays 10 seconds, run shards are above 0, no console or page errors, and a screenshot is saved.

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
  - All nine tasks. One 45-second run with zero upgrades: Boot ("Click to start") -> Run -> Results -> Run.
  - Rules in `src/rules` (`rng`, `balance`, `crystals`, `format`, `run`): spawning, the pulse, crit (0% for now), Volatile blasts through a cascade queue, shard pieces and the magnet, combo, the timer with the half-speed final second, and the 50% sweep at time-up. 70 unit tests, including determinism and a test that fails if anything in `src/rules` imports Phaser or touches the DOM, `Math.random` or `Date`.
  - View: every texture drawn in code at boot (three shapes per crystal kind, glow, shard, spark). Crystals, pieces, rings and particles are pooled. HUD strip with shards, combo and the timer bar.
  - Feedback, first pass only: white hit flash and squash, pulse ring, orange blast ring, shatter particles, 5 px shake on a shatter and on a blast, and three sounds (hit, shatter, collect). M mutes.
  - Debug hook `window.__plinkplinkboom` (dev, or `?debug=1` in a production build) and a dev-only Tweakpane panel with "Copy as JSON".
  - Not built, by design: Title scene, pause overlay, save data, upgrades, Core, bloom, web fonts, damage numbers.
- How to run:
  - `npm install`, then `npm run dev` and open the address it prints (http://localhost:5173). The tuning panel is top right.
  - `npm run build` then `npx vite preview` serves the production build on http://localhost:4173. Add `?debug=1` for the debug hook; the panel is not in that build.
  - Click to start. Move the mouse; the pulse fires by itself. Space or Enter on the results screen starts the next run. M mutes.
- Gate A verdict, 2026-12-22: **accepted.** Feedback applied on this branch: shatter shake 2 px -> 5 px in `balance.ts` and SPEC section 8. The other tuned values (pulse interval 0.4 s, damage 1, radius 70 px, spawn rate 3 per second, field cap 14, magnet radius 120 px, combo window 1.5 s, blast shake 5 px) came back unchanged. `npm run verify` was run again afterwards and passes with the same results as below.
- `npm run verify` result: passes (exit code 0).
  - check: `tsc --noEmit` clean, Biome clean over 31 files, 70 of 70 unit tests pass.
  - sim: runs (reports only; no targets enforced until Milestone 2).
  - build: `dist/` is 1,574 kB of JavaScript (422 kB gzipped), nearly all of it Phaser, plus a 2 kB ZzFX chunk. No Tweakpane code in it.
  - smoke: 4 of 4 Playwright tests pass in Chromium, with no console or page errors. Screenshots are in `artifacts/` (`m1-boot.png`, `m1-run.png`, `m1-results.png`).
- Measured (first-run shards from a bot run, frame time if available):
  - Acceptance: a run is 45.000 s of game time at 60, 30 and 144 steps per second (unit tests). In the real build one run took 46.05 s on the clock, which is 45 s plus the half-speed final second.
  - Restart: Space on Results to a fresh, running field took 25 ms in headless Chromium. The smoke test fails above 2 s.
  - First-run shards, `npm run sim`, 20 seeds, a bot that walks to the nearest crystal at 900 px/s and picks up nearby pieces: mean 60, range 52 to 69, about 28 crystals shattered. A second bot in the real build that skips Dense crystals and hops between the others scored 78 with a best combo of 18. **Both are above the SPEC section 10 target of 30 to 45.** These bots never hesitate or miss, so a person will score lower; how much lower is for the playtest to say. I have not retuned anything: balance is Milestone 4, or your call at this gate.
  - First shatter: 0.82 s when the first crystal is a Common, 2.42 s on a Volatile, 5.62 s on a Dense. Mean over 20 seeds 1.38 s.
  - Field never sat empty in any simulated run (longest 0.00 s).
  - Frame time: mean 16.67 ms, 95th percentile 16.8 ms over 2,753 frames. This is headless Chromium on software WebGL (SwiftShader) at 1280x720 with the starting field of 14 crystals, so it shows the game holds 60 fps there, not how it runs on integrated graphics or with a late-game field.
- Known issues:
  - I cannot hear the sounds or judge the look. The three sounds are untested by ear; their ZzFX parameters are first guesses.
  - A Dense crystal takes 14 pulses (5.6 s) and shows no damage state between hits, only the flash on each hit. Damage numbers and cracks are later work.
  - Pieces left behind: a piece only becomes collectable 0.25 s after the shatter, and the magnet radius is 120 px. A player who moves on at once leaves the shards on the floor, and they then count at 50% at time-up. The hopping bot left many behind (see `artifacts/m1-run.png`). This may be the intended tension with the Magnet upgrade, or it may feel like the game is not paying out.
  - Fonts are system fallbacks until the Fontsource task in Milestone 3. No bloom yet.
  - No pause yet: Esc does nothing. The game does pause itself when the tab is hidden.
  - The dev-only tuning panel covers the right end of the HUD strip, where "MUTED (M)" appears.
  - Only Chromium is tested. Firefox, WebKit and touch are Milestone 4.
  - Unrelated to the game: the Python scaffold that was untracked when I started (`.python-version`, `pyproject.toml`, `src/main.py`, `src/gameinaday/`) disappeared from the folder during the session. I did not delete it. `uv.lock` is still there, untracked and untouched.
- Worth looking at while playing:
  - The four gate questions, and first of all whether sitting on a crystal while the pulse ticks is satisfying or feels like waiting. At 1 damage per 0.40 s most of a run is spent parked.
  - Pulse interval and radius are the two sliders most likely to change the feel. Try interval 0.25 to 0.30 and radius 90 to 110.
  - Whether the faint cursor ring and the brighter pulse ring are enough to tell where the pulse is and what it hit.
  - Combo: the window is 1.5 s, so a chain needs a shatter at least every third pulse. Watch the thin bar under the combo number. Does chasing a combo feel possible with zero upgrades?
  - Shard pickup: do pieces reach you, or do you find yourself going back for them?
  - Volatile crystals: is the blast noticeable, and worth steering toward?
  - Shake: 5 px on a shatter and 5 px on a blast (the shatter value was 2 px before the gate feedback). Both are sliders; 0 turns them off.
  - The last five seconds and the half-speed final second: readable, or abrupt?
  - Send back the "Copy as JSON" values with your notes and I will make them the defaults.

---

## Milestone 2: meta loop and content

**Goal:** the whole game is playable from Title to Win with placeholder polish.

### Tasks

- [x] Game state, `save.ts` with validation, and "Reset progress".
- [x] `upgrades.ts` with all 20 upgrades and Core Breaker, `cost()`, requirements and tree positions. `stats.ts` deriving player stats from levels. Unit tests for costs and for every derived stat.
- [x] Every upgrade effect in `run.ts`: crit, Chain Lightning, Shockwave, Volatile Seeds, Giant Pulse, Gilded crystals and Overtime, Drones, Deep Veins kinds, Shard Value and Rich Veins, Momentum, Extra Time, Dense Field, Magnet. One unit test per effect.
- [x] Tree scene per SPEC section 5: layout from data, four node states, tooltips, buy, hold to repeat, "Go again".
- [x] Title scene, the Results to Tree to Run flow, and the pause overlay with settings.
- [x] The Core per SPEC section 6, and the Win scene with "New game" and "Keep playing".
- [x] `tools/sim.ts`: a bot that steers toward the densest cluster, a greedy buyer, a table of shards and purchases per run, runs to win, and `--assert` for the targets in SPEC section 10. Include weak and strong bot settings.
- [x] Remaining debug hook calls (`grant`, `setLevel`).
- [x] Smoke tests: buy an upgrade and see the stat change; the save survives a reload; a forced Core break reaches the Win screen.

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
  - All nine tasks. The game plays from Title to Win: Title -> Run -> Results -> Tree -> Run -> ... -> Win, with a pause overlay and a save.
  - Rules (`src/rules`): the game state and run banking (`game.ts`), save validation (`save.ts`), the upgrade table with 20 upgrades and Core Breaker (`upgrades.ts`), stats derived from levels (`stats.ts`), four more crystal kinds and the Core (`crystals.ts`), and every upgrade effect in `run.ts`: crit, Chain Lightning, Shockwave, Volatile Seeds, Giant Pulse, Gilded crystals, Overtime, Drones, Deep Veins, and the Core.
  - Scenes: Title (with "Reset progress"), Tree (nodes laid out from the upgrade table, four states, tooltip, buy, hold to repeat, "Go again"), Pause (Resume, Sound, Quality, Screen shake, Reset progress), Win ("Keep playing", "New game"). Results now leads to the Tree and shows "NEW BEST".
  - Run view: arcs and drone shots as straight lines, drones circling the cursor, a thin ring per Shockwave, a heavier ring for a giant pulse, Gilded crystals blinking in their last second, a Core HP bar under the HUD strip, three crack stages on the Core, and a flash and slowed particle burst when it breaks.
  - Debug hook: `grant`, `setLevel`, and `getState()` now reports the bank and the levels.
  - `tools/sim.ts`: three bots, a greedy buyer, a table per bot, and a check of every SPEC section 10 target.
  - Not built, by design (Milestone 3): the feel list beyond what Milestone 1 had, new sounds, bloom, web fonts, damage numbers, final layout of any screen.
- How to run:
  - `npm run dev`, then open http://localhost:5173. Or `npm run build`, `npx vite preview`, and open http://localhost:4173.
  - To skip ahead while playtesting, open the page with `?debug=1` (dev builds have the hook already) and type in the browser console: `__plinkplinkboom.grant(50000)` for shards, or `__plinkplinkboom.setLevel('deep', 3)` for a level. Both save.
  - Esc pauses. M mutes. Space or Enter is the primary action on every screen.
- Gate B verdict, 2026-12-22: **accepted.** No tuning values came back. Two notes:
  - "Does each run feel stronger than the last?" Yes, when upgrades are bought in between. Nothing to change.
  - "Is the tree readable?" Barely: fuzzy, but clear enough to make out. Addressed on this branch:
    - Cause, reproduced in screenshots: the game is drawn at 1280x720 and the browser stretches the canvas to fit the window. At 1280x720 the Tree is sharp; in a 1920x1080 window every pixel is stretched 1.5 times and the 12 px and 15 px labels go soft. Text placed on half pixels added a little blur of its own.
    - Changed: node names 15 px to 18 px; costs and requirements 12 px to 15 px bold; node marks 20 px to 22 px; level pips 6x4 to 8x6; brighter text on locked and unaffordable nodes; a locked node's requirement on two short lines ("Needs / Pulse Power 3"), which also stops neighbouring labels running into each other; five nodes moved 10 px to make room (Magnet down, Momentum, Rich Veins, Deep Veins and Drones up); text now snaps to whole pixels (`roundPixels`), in every scene.
    - Not changed: the stretch itself. The Tree is easier to read in a large window but still soft, and so is every other screen. Fixing that means drawing the game at more than 1280x720, which touches a rule in `AGENTS.md` and the performance budget, so it is under "Questions for Shane" below.
    - I can only compare screenshots; whether it now reads well on your screen is yours to judge.
  - `npm run verify` was run again afterwards and passes with the same results as below (the JavaScript is 1,605 kB, 432 kB gzipped). SPEC.md did not need a change: no rule or number in it moved.
  - `origin/main` already contains this branch up to the gate report (`26fb805`). The commit with this fix is one commit after that, so the branch needs merging once more.
- Simulation summary (runs to win for weak, typical and strong bots; any run with nothing affordable):
  - Runs to win, 5 playthroughs per bot, real rules: **weak 20, typical 16, strong 15**. Every seed of a bot won on the same run. All are inside the 12 to 24 window this milestone asks for, and inside the final SPEC 10 targets (typical 15 to 20, weak at most 24, strong at least 12).
  - No run with nothing affordable, for any bot, and no run spent saving for Core Breaker.
  - The field never sat empty (longest 0.00 s over 255 runs).
  - Three SPEC 10 targets miss. I have not tuned anything; tuning is Milestone 4.
    - Shards from the first run: 63.6 mean for the typical bot, against 30 to 45. The same miss Gate A showed.
    - Upgrades bought after the first run: 3 or 4, against 1 or 2. A consequence of the line above.
    - Late-game shatter rate: 21.8 per second, against 10 to 13.
  - Shape of a typical playthrough: income roughly doubles each run until run 13, then jumps (200k on run 13, 921k on run 14) when Ruby and Prism crystals arrive together with Rich Veins. Core Breaker is bought after run 14, the Core is at 38% after run 15 without the bot going for it, and it breaks 68 seconds into run 16.
  - Limits of these numbers: the bots are guesses at a weak, typical and strong player (see the Decision log), and the buyer is greedy. A person who saves for a favourite upgrade or ignores a branch will take a different number of runs.
- `npm run verify` result: passes (exit code 0).
  - check: `tsc --noEmit` clean, Biome clean over 46 files, 242 of 242 unit tests pass in 9 files.
  - sim: runs and reports as above; it exits 0 because `--assert` is not part of `verify` until Milestone 4. With `--assert` it would fail on the three misses.
  - build: `dist/` is 1,605 kB of JavaScript (432 kB gzipped) plus the 2 kB ZzFX chunk. No Tweakpane code in it.
  - smoke: 11 of 11 Playwright tests pass in Chromium with no console or page errors: the four from Milestone 1 on the new flow, plus buy an upgrade and see the run get longer, hold to keep buying, the save survives a reload, a corrupt save starts a fresh game, Esc pauses and resumes, "Reset progress" wipes the save on the second click, and a forced Core break reaches the Win screen. Screenshots are in `artifacts/` (`m2-title.png`, `m2-run.png`, `m2-results.png`, `m2-tree.png`, `m2-pause.png`, `m2-core.png`, `m2-win.png`).
  - Acceptance criteria: every upgrade has a unit test of its effect in a run (`tests/effects.test.ts`) and of its stat (`tests/stats.test.ts`); a corrupt save is covered by unit tests and by a smoke test.
- Known issues:
  - **`main` does not contain Milestone 1.** When I started, `main` and `origin/main` were both at `d1d7536` ("rename the game") with no game code. I branched `m2-meta-content` from the tip of `m1-core-toy` and did not touch `main`. Merging `m1-core-toy` first, then this branch, gives the history the plan describes.
  - I did not measure frame time this milestone. A late-game field has up to 54 crystals, 25 shatters a second and a Shockwave ring per shatter; how that runs on real hardware is unknown.
  - I cannot hear or judge the look. No sounds were added: a purchase reuses the collect sound, a refused purchase reuses the hit sound, and arcs, drones, Gilded crystals and the Core break have none of their own.
  - The Tree tooltip sits beside the hovered node and covers neighbouring nodes while it shows.
  - Late in the game the combo never drops: the bots end runs with best combos above 1,000, so the multiplier sits at its cap for most of the run. The combo may stop being something the player thinks about.
  - The game pauses whenever the window loses focus, as SPEC 2 says. Clicking into another window or the browser's developer tools opens the pause overlay.
  - A win skips the Results screen, so the winning run's shard count is never shown.
  - Placeholders for Milestone 3: the Core break is a flash and a slowed particle burst, not real slow motion; arcs are straight lines; the Prism is plain white with no hue cycle; fonts are system fallbacks; node glyphs are two letters.
  - The dev-only tuning panel still covers the top right corner, which on the Tree screen is where "CORE BEST" appears. It has no sliders for the upgrade numbers.
  - Only Chromium is tested. Firefox, WebKit and touch are Milestone 4.
  - The repository layout in `AGENTS.md` does not list three files this milestone added: `src/rules/game.ts`, `src/store.ts` and `src/scenes/Pause.ts`. I left `AGENTS.md` alone; the Decision log explains the first two.
  - `uv.lock` is still in the folder, untracked and untouched.
- Worth looking at while playing:
  - The four gate questions. For "does each run feel stronger than the last", the first five or six runs are where the bots buy Pulse Power, Wide Pulse, Quick Pulse, Shard Value, Dense Field and Extra Time.
  - The first Tree visit. The typical bot arrives with about 60 shards and buys three things. Is that a good first choice, or too much at once?
  - Tree readability: the two-letter marks, the name and cost under each node, Core Breaker sitting on the hub with its two requirement lines, and the tooltip covering neighbours.
  - Hold to buy: 300 ms, then a level every 100 ms. Too fast to stop in time on an expensive node?
  - Upgrades that may feel useless or mandatory. In the simulation every upgrade gets bought because the buyer is greedy, so it cannot answer this. Candidates to watch: Magnet (do you notice it?), Overtime (at most 9 s and only through Gilded crystals), Drones and Chain Lightning (can you see what they hit?).
  - The Core fight. You have to keep the pulse ring touching the Core; the HP bar is under the HUD strip and the Core cracks at 75%, 50% and 25%. Is it clear that blasts do nothing to it, and clear when an attempt is hopeless?
  - The jump around runs 13 and 14, when income goes up more than four times in one run. Exciting, or does it make everything before it feel pointless?
  - Results -> Tree -> Run is now two key presses. Does going again still feel instant?
  - The pause overlay: Quality Low halves shatter particles and hides Shockwave rings; Screen shake Off stops both shakes.

---

## Milestone 3: feel and look

**Goal:** the game looks and sounds finished. Expect two or three feedback rounds at this gate.

### Tasks

- [x] Draw at the window's size on High quality, 1280x720 on Low (SPEC section 3): a render scale from the window and the Quality setting, cameras zoomed so positions stay 1280x720, textures and text made at the larger size, pointer positions converted. Added from the Gate B question; done ahead of the Milestone 3 kickoff.
- [x] Every row of the feel list in SPEC section 8, with the shared rules under it.
- [x] Final crystal textures, glow sprites and palette from SPEC section 7.
- [x] Camera bloom with the WebGL guard, tied to the Quality setting.
- [x] Fonts through Fontsource. HUD, Results, Tree, Title, Win and pause screens laid out and styled.
- [x] Full ZzFX sound set, the combo pitch ramp, sound throttling, mute.
- [x] Screen shake setting. Compact number formatting everywhere.
- [x] Feel values added to the tuning panel: shake sizes, particle counts, flash and squash timings, ring timings, volumes.
- [x] Screenshots of Title, an early run, a late run, Tree and Win saved to `artifacts/` by the smoke tests.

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

- Built:
  - All nine tasks. The game looks and sounds complete from Title to Win; whether it looks and sounds good is the gate question, and is yours.
  - Feel: every row of the SPEC 8 list, mapped to its file below. New on the field: floating damage numbers (gold and larger for a crit), jagged Chain Lightning arcs, drone beams, a glow on every shatter, blast and pickup, shard pieces that stretch into streaks as the magnet pulls them, a sparkle on a Gilded spawn, chips and a ring each time the Core loses a quarter of its HP, and the Core break (white flash, 240 particles in five blasts, 1.5 s of slow motion).
  - Look: final crystal textures (a lit face, a shaded face, a glint; a hot centre on Volatile, a star on Gilded, a bright heart in the Core), the Prism's hue cycle, breathing glows, a starfield backdrop, and camera bloom on High quality.
  - Type and screens: Rajdhani and JetBrains Mono through Fontsource. The HUD strip, Title, Results, Tree, Win and pause screens are laid out on shared text styles, panels and buttons. The HUD strip has mute and pause buttons.
  - Sound: 15 ZzFX sounds, one per Audio cell of the feel list, with the shatter pitch ramp and the combo chime. M mutes on every screen.
  - Tuning panel: a slider for every feel value (47 sliders), and "Copy as JSON" copies them all.
  - The rules in `src/rules` did not change, apart from three additions the view reads: `formatDamage` and `formatClock` in `format.ts`, the view-only `shimmer` flag in the crystal table, and the feel values in `balance.ts`. `run.ts`, `stats.ts`, `upgrades.ts` and the simulation are untouched, so the balance numbers are the same as at Gate B.
- How to run:
  - `npm run dev`, then open http://localhost:5173. Or `npm run build`, `npx vite preview`, and open http://localhost:4173.
  - The tuning panel (dev build only) is now bottom left and starts folded: click "Tuning" to open it. The backquote key hides and shows it. The feel folders start closed.
  - To see the late game without playing to it, open the page with `?debug=1` (the dev build has the hook already) and paste in the browser console: `for (const id of ['power','quick','flaw','fracture','overcharge','wide','chain','shock','seeds','giant','value','magnet','gilded','momentum','rich','time','dense','drones','deep','overtime']) __plinkplinkboom.setLevel(id, 99)`. Add `__plinkplinkboom.setLevel('core', 1)` to put the Core in the next run. Both save, so use "Reset progress" afterwards.
  - Esc pauses. M mutes. Space or Enter is the primary action on every screen.
- Branch: `m3-feel-look` already existed when the kickoff came, at the same commit as local `main` (`4e0677d`), so I continued on it; that is the branch from `main` the kickoff asks for. `main` held all of Milestone 2 and the render-size task. `origin/main` is two commits behind local `main`. I pushed nothing.
- Feel list coverage (row, file). Every event is turned into feedback in `present()` in `src/scenes/Run.ts`, one `case` per event, except the two Tree rows. The sounds are rows in `src/audio/sounds.ts`, played by `src/audio/sfx.ts`.

  | Row | Visual | Audio |
  |---|---|---|
  | Pulse fires | `src/view/fieldView.ts`: `ring()`, `updateRings()`. Grows to the pulse radius and fades in 0.18 s; heavier for a giant pulse | `tick`, only when the pulse hit nothing |
  | Hit | `fieldView.ts`: `hitCrystal()`, `updateCrystals()`. White for 60 ms, squash to 90% and back in 100 ms | `hit`, once per pulse that connects |
  | Crit | `fieldView.ts`: `damageNumber()`, gold and 28 px against 18 px; glyphs from `src/view/numberFont.ts` | `crit`, in place of `hit` |
  | Shatter | `fieldView.ts`: `shatter()`, `burst()` (8 to 14 particles in the crystal's colour, plus a glow); pieces fly out in `updatePieces()` from the scatter in `src/rules/run.ts`; `shakeField()` in `Run.ts`, 5 px | `shatter`, pitched by `shatterRate()` in `src/audio/pitch.ts`: one semitone per 5 combo, up to 12 |
  | Volatile blast | `Run.ts` `Blast` case: `fieldView.ring()` in orange to 120 px and `flare()`; `shakeField()`, 5 px | `blast` |
  | Chain arc | `fieldView.ts`: `arc()`, 80 ms; the jagged lines are drawn by `drawBolts()` in `src/view/textures.ts` | `zap` |
  | Shard collected | `fieldView.ts`: `updatePieces()` stretches a pulled piece toward the cursor; `src/view/hud.ts`: `popShards()` and the counter in `update()` | `collect` |
  | Combo passes each 10 | `hud.ts`: `comboMilestone()` (pulse) and the tint steps in `update()` | `chime`, pitched by `chimeRate()` in `pitch.ts` |
  | Gilded spawns | `fieldView.ts`: `sparkle()` (ten small stars and a glow) | `ping` |
  | 5 s left | `hud.ts`: `update()` turns the timer bar red and pulses it | `warn`, on each `TimeWarning` event |
  | Time-up | `fieldView.ts`: `beginSweep()`, `updateSweep()` (pieces fly to the counter, field dims) | `timeup` |
  | Purchase | `src/scenes/Tree.ts`: `buy()` pops the node, `runLights()` sends a light along each link to it, `showBank()` counts the bank down | `buy` |
  | Cannot afford | `Tree.ts`: `buy()` sets the node shaking, drawn in `update()` | `deny` |
  | Core hit | `fieldView.ts`: `hitCrystal()` (flash), `updateCracks()` (one more crack at 75%, 50%, 25%), `coreCrack()` (chips, glow, ring) | `knock` |
  | Core breaks | `Run.ts` `CoreBreak` case: flash on every camera, `shakeField()` 14 px; `fieldView.ts`: `coreBreak()`, `updateBreak()` (240 particles); slow motion from `coreBreakScale()` in `Run.ts` | `coreBreak` |

  - Shared rules: at most one shatter sound per 40 ms is `minGapMs` in `sounds.ts`, enforced in `sfx.ts` (unit test). Screen shake respects the setting in `shakeField()` in `Run.ts` (smoke test). Damage numbers only for crits and for hits of 10% or more of max HP is `showsDamageNumber()` in `src/view/feedback.ts` (unit test).
- Acceptance criteria:
  - `npm run verify` passes.
  - Every feel-list row is mapped above.
  - Low quality and the Canvas fallback run with no errors: two smoke tests in `e2e/fallback.spec.ts` play the whole loop (run, pause, Results, Tree purchase, second run) on each. The Canvas test takes WebGL away before the page loads, so it is the real `Phaser.AUTO` fallback, with no bloom.
- `npm run verify` result: passes (exit code 0).
  - check: `tsc --noEmit` clean, Biome clean over 62 files, 293 of 293 unit tests pass in 14 files (253 in 10 files at the start of the milestone).
  - sim: the same as at Gate B, because the rules did not change. Runs to win: weak 20, typical 16, strong 15. The same three SPEC 10 targets miss (first-run shards, upgrades after the first run, late-game shatter rate). Tuning is Milestone 4.
  - build: `dist/` is 1,625 kB of JavaScript (439 kB gzipped), a 1.65 kB ZzFX chunk, 0.86 kB of CSS and eight font files: 68 kB of woff2, plus 64 kB of woff fallbacks that a current browser does not fetch. No Tweakpane code in it.
  - smoke: 21 of 21 Playwright tests pass in Chromium with no console or page errors (11 at Gate B, 15 when this milestone was kicked off). New this milestone: Canvas fallback, Low quality, bloom follows Quality, the fonts are loaded and nothing is fetched from another host, sound plays after the first click, M mutes, Screen shake Off stops every shake, a late-game run stays inside the caps, and the Core explosion has 200 or more particles.
  - Screenshots in `artifacts/`: `m3-title.png`, `m3-run-early.png`, `m3-run-late.png`, `m3-tree.png`, `m3-tree-late.png`, `m3-win.png`, and also `m3-results.png`, `m3-pause.png`, `m3-core.png`, `m3-run-1080p.png`, `m3-tree-1080p.png`, `m3-pause-low.png`, `m3-low-quality.png`, `m3-canvas-fallback.png`.
- Measured:
  - Frame time, late game (every upgrade at its maximum), pointer circling for 10 s, headless Chromium on software WebGL (SwiftShader). This is a CPU drawing every pixel, so it shows relative cost, not what a GPU does.

    | Window | Quality | Canvas | Mean frame | 95th percentile |
    |---|---|---|---|---|
    | 1280x720 | High | 1280x720, bloom | 57.3 ms | 66.7 ms |
    | 1920x1080 | High | 1920x1080, bloom | 123.6 ms | 150.0 ms |
    | 2560x1440 | High | 2560x1440, bloom | 230.9 ms | 283.3 ms |
    | 1280x720 | Low | 1280x720, no bloom | 22.7 ms | 33.4 ms |
    | 1920x1080 | Low | 1280x720, no bloom | 27.3 ms | 33.4 ms |

    Before this milestone's effects and bloom the same test gave 17.1, 30.6 and 51.4 ms at the three sizes. On the software renderer, bloom is most of the added cost on High, and Low costs about 6 ms more than it did.
  - Caps: in the late-game smoke test live particles stayed at or under 600 and damage numbers at or under 40. The Core explosion reached 200 or more live particles.
  - Sounds, built by ZzFX and measured from the samples (length, and pitch through the sound). None clips and none is silent.

    | Sound | Length | Pitch |
    |---|---|---|
    | tick | 24 ms | 330 Hz |
    | hit | 35 ms | about 680 Hz |
    | crit | 68 ms | 1,230 Hz jumping to 1,500 Hz |
    | shatter | 190 ms | noise, about 2,100 Hz |
    | blast | 314 ms | 108 Hz falling to 51 Hz |
    | zap | 70 ms | 1,400 Hz falling to 570 Hz |
    | collect | 70 ms | 1,225 Hz jumping to 1,600 Hz |
    | chime | 374 ms | 925 Hz, then 1,177 Hz |
    | ping | 400 ms | 1,760 Hz |
    | warn | 80 ms | about 520 Hz |
    | timeup | 600 ms | 593 Hz falling to 270 Hz |
    | buy | 224 ms | 536 Hz, then 785 Hz |
    | deny | 110 ms | about 110 Hz |
    | knock | 150 ms | about 70 Hz |
    | coreBreak | 1,580 ms | noise, about 1,800 Hz, with an echo |
- Known issues:
  - **I cannot hear or see the result.** The 15 sounds are ZzFX parameters chosen from the numbers above; none has been heard. I checked layouts, overlaps and that each effect draws from screenshots, not whether they look good.
  - **Bloom is costly on a software renderer** (table above), and the automatic switch to Low is a Milestone 4 task. On a machine with a GPU I expect it to be cheap, but I have not measured one. If High stutters in a large window, set Quality to Low in the pause overlay and tell me the size of the window.
  - **I changed three time budgets in the smoke tests.** With bloom on, the software renderer the tests use holds about 21 fps at 1280x720 and 9 fps at 1920x1080, and Phaser caps the frame delta for its first 120 frames, so the game runs slower than the clock there. "Plays 10 seconds" now plays until the run timer has dropped by 10 s, and the two waits for a Common crystal to shatter went from 8 s to 30 s. Every assertion is the same or tighter. Bloom stays on in the tests. When Milestone 4 adds the automatic switch to Low, these tests will trip it and will need a way to hold High.
  - The late game is busy. The damage-number rule in SPEC 8 lets most late-game hits show a number, so the cap of 40 is reached and ordinary numbers are dropped. "Damage numbers: min share of HP" in the panel changes it.
  - A Gilded crystal that is on the field when a run starts gets no sparkle and no ping: the starting field is filled before the first step, so there is no spawn event for it.
  - On the Canvas fallback there is no bloom, and particles are drawn untinted (white). Phaser applies particle tint on WebGL only.
  - Tree node marks are still two letters, not icons. The tooltip still covers neighbouring nodes while it shows.
  - Still true from Gate B: late in the game the combo never drops, so the multiplier sits at its cap; a win skips the Results screen; the game pauses whenever the window loses focus.
  - In dev, the folded tuning panel covers the key hint at the bottom left of the Title and Win screens. The backquote key hides it.
  - Headless Chromium on SwiftShader sometimes logs one WebGL warning at boot ("glBlitFramebufferANGLE: Blit feedback loop"), in some loads and not in others. Phaser's source never calls that function and nothing is missing from the picture, so I take it for the browser's own canvas handling on the software renderer. It is a warning, not an error, and I did not find its cause.
  - The repository layout in `AGENTS.md` does not list the files this milestone added: `src/audio/sounds.ts`, `src/audio/pitch.ts`, `src/view/fonts.ts`, `src/view/ui.ts`, `src/view/numberFont.ts`, `src/view/feedback.ts`, `src/debug/tuned.ts`. I left `AGENTS.md` alone.
  - I deleted the seven `m2-*.png` files in `artifacts/`: my smoke runs had overwritten them with Milestone 3 pictures. `artifacts/` is not in git.
  - Only Chromium is tested. Firefox, WebKit and touch are Milestone 4.
  - `uv.lock` is still in the folder, untracked and untouched.
- Worth looking at while playing:
  - The three gate questions. For "too loud, too busy or too shaky", each has sliders now: the Sound folder has a volume per sound, Particles and Damage numbers thin the field out, and Shake has the three sizes. Send back "Copy as JSON" and I will make the values the defaults.
  - Sound first, because nothing here has been heard. The ones most likely to be wrong: `shatter` and `collect` (they play most often), `tick` (every pulse that hits nothing, at volume 0.15), `knock` (every pulse that hits the Core), and `coreBreak` (1.6 s long). Listen for the shatter pitch climbing with the combo, and whether an octave is too much.
  - Bloom: threshold 0.6, blur 1.5 px, strength 0.7. The first thing to try if crystals look washed out is strength 0.4; if they look flat, 1.0. Compare with Quality Low, which has no bloom.
  - Damage numbers at zero upgrades: every pulse on a Common shows "1". Helpful, or clutter? With "min share of HP" above 0.5 a pulse of 1 damage no longer shows on a Common, and only crits do.
  - The late game with everything maxed (console line above): can you still tell where the pulse is and what it hit? `m3-run-late.png` is that screen.
  - The Core fight and the break: the HP bar, the cracks at each quarter with their burst, then the flash and slow motion. Is 1.5 s the right length, and is the flash too much? Screen shake Off removes the shake, not the flash.
  - The Prism's hue cycle (6 s a turn): does it still read as the white kind?
  - Text: is every screen readable at a glance, at the size of your window? The Tree now has branch names; the locked requirements are in the label font.
  - The Title line ("Sweep the pulse through the crystals. Bank the shards. Break the Core.") and the two-colour name are a first draft.
  - The HUD mute and pause buttons: reachable without losing the pulse, or in the way?

---

## Milestone 4: balance, performance, ship

**Goal:** tuned, fast, and ready to host as static files.

### Tasks

- [x] Tune `balance.ts` with `npm run sim` until every target in SPEC section 10 passes for weak, typical and strong bots. Turn on `--assert` in `verify`. Update the numbers in `SPEC.md`.
- [x] Worst-case performance scene through the debug hook (54 crystals, 400 pieces, 600 particles). Record frame times. Add the automatic switch to Low quality.
- [x] Check that nothing allocates in the hot paths. Fix what the profile shows.
- [x] Run the smoke tests in Chromium, Firefox and WebKit. Check touch input.
- [x] Production build with a relative base path so `dist/` works from a subfolder. Confirm the tuning panel is not in the bundle.
- [x] `README.md`: how to play, how to run, how to build, how to host `dist/` on a static host.
- [x] Report the bundle size.

### Acceptance criteria

- `npm run verify` passes in all three browser engines, with `sim -- --assert`.
- `dist/` runs when served from a subfolder.
- The production bundle contains no Tweakpane code.

### Gate D: Shane decides

- Full playthrough from a fresh save to the Win screen.
- Sign-off, then Shane deploys. The agent prepares `dist/` and instructions and does not publish anything.

### Gate D report

_Agent fills this in, then stops._

- Built:
  - All seven tasks. The game is tuned, measured and packaged; nothing is deployed.
  - Balance: every SPEC 10 target passes in the simulation, and `verify` now fails if one stops passing.
  - Performance: a worst-case scene in the debug hook, `npm run perf` to time it, `npm run profile` to see what allocates, two fixes from that profile, and the automatic switch to Low quality with its notice.
  - Browsers: `npm run smoke` runs in Chromium, Firefox and WebKit, with touch tests.
  - Shipping: the build is proven to run from a subfolder and to hold no Tweakpane code, `npm run bundle` reports its size, and `README.md` says how to play, run, build and host.
- How to run, for the playthrough:
  - `npm run build`, then `npx vite preview`, and open http://localhost:4173. Use "Reset progress" on the Title screen for a fresh save: a save from before this milestone still loads, but it was earned at the old prices.
  - `dist/` is ready to host as it is. `README.md`, "Host it", has the steps. I have not published anything.
  - The tests need `npx playwright install firefox webkit` once on a new machine. Nothing new is in `package.json`.
- Final balance (runs to win for weak, typical and strong bots):
  - **Weak 21, typical 18, strong 16 or 17**, as medians of 12 playthroughs each (ranges 21 to 23, 17 to 18, 16 to 17). At Gate C they were 20, 16 and 15, with three targets missed.
  - Every SPEC 10 target, 12 playthroughs per bot (the default 5 give the same verdicts):

    | Target | Measured |
    |---|---|
    | Shards from the first run: 30 to 45 | mean 41.4, range 32 to 47 (was 64) |
    | Upgrades affordable after the first run: 1 or 2 | 2 in every playthrough: Pulse Power and Wide Pulse (was 3 or 4) |
    | Runs to win, typical: 15 to 20 | 18 |
    | Runs to win, weak: at most 24 | 21 |
    | Runs to win, strong: at least 12 | 16 or 17 |
    | Runs with nothing affordable: 0 | 0, and no run spent saving for Core Breaker |
    | Late-game shatter rate: 10 to 13 per second | 11.4 (was 21.8) |
    | Field never empty for more than 1 s | longest 0.03 s over 669 runs |

  - A typical playthrough is 18 runs and 19 minutes of run time, so 20 to 30 minutes with the Tree screens (pillar 4).
  - What changed, with the reason for each, is the table in SPEC section 10. In short: Common HP 2 to 3, Dense shards 6 to 4, field cap 14 to 12, Dense Field spawn rate x1.2 to x1.08 per level, every cost growth factor lower, Quick Pulse base cost 20 to 25, Core Breaker 600,000 to 300,000, Core HP 75,000 to 50,000.
  - **The zero-upgrade run is slower than the one Gate A accepted.** A Common takes three pulses (1.2 s), not two. After the first level of Pulse Power it takes two again, and after the second, one. This was the only way I found to bring the first run under 45 shards: every starting crystal paid about the same per pulse, and a lower combo step or a sparser field only got it to 53 to 57. It is the change most worth your judgement in the playthrough.
  - **The numbers are tuned to bots, not to people.** The three bots are the Milestone 2 guesses at a weak, a typical and a strong player, unchanged. If your own first run on a fresh save scores far outside 30 to 45 shards, tell me the score: the bots are then what is wrong, and the numbers want another pass.
- Performance (worst-case frame times, bundle size):
  - Worst case: `window.__plinkplinkboom.worstCase()` holds 54 crystals, 400 shard pieces and 600 particles with every upgrade at its maximum. `npm run perf` times it for 8 s per setting; the test checks the load was really there (54 crystals, 380 or more pieces, 560 or more particles on High).
  - On this machine's integrated graphics (AMD Radeon 880M, 165 Hz display, Chromium, `PERF_GPU=1 npm run perf`):

    | Window | Quality | Canvas | Mean frame | 95th percentile | Longest | Frames per second |
    |---|---|---|---|---|---|---|
    | 1280x720 | High | 1280x720 | 6.1 ms | 6.2 ms | 24.1 ms | 164 |
    | 1280x720 | Low | 1280x720 | 6.1 ms | 6.3 ms | 7.0 ms | 165 |
    | 1920x1080 | High | 1920x1080 | 6.1 ms | 6.2 ms | 6.4 ms | 165 |
    | 1920x1080 | Low | 1280x720 | 6.1 ms | 6.3 ms | 6.5 ms | 165 |

    6.1 ms is the display's refresh interval: the worst case holds 165 frames a second there, against a budget of 60. With the frame cap lifted (`PERF_UNCAPPED=1`) the mean was 0.9 ms at 1280x720 High and 1.8 ms at 1920x1080 High, which is mostly the main thread's share of a frame.
  - On the software renderer the tests use (SwiftShader, no graphics card): 64.3 ms mean at 1280x720 High, 48.2 ms Low; 129.1 ms at 1920x1080 High, 51.3 ms Low. That is 15 and 21 frames a second at 1280x720. A machine like that is what the switch to Low is for, and Low does not reach 60 there.
  - Automatic switch to Low: three seconds in a row under 45 frames a second during a run switch the game to Low, save it and show a notice for 8 s. Once per visit. Unit tests cover the rule; a smoke test shows it happen in the real build in a 1920x1080 window, and shows that a player who turns High back on keeps it. Screenshot: `artifacts/m4-auto-low.png`.
  - Allocations (`PERF_GPU=1 npm run profile`, worst case, per frame): 120.9 kB before, 104.5 kB after two fixes. Of that, Phaser's renderer is 99.8 kB, the view 2.1 kB, the rules 285 B, the scenes 127 B. No function of the game makes an object, an array or a closure per frame or per step; what is left in the game's own code is the browser boxing fractional numbers. The two fixes: damage numbers no longer make Phaser measure their text every frame (13.2 kB a frame), and a crystal at rest is not given the same scale again.
  - Bundle (`npm run bundle`): 12 files, 1,764 kB on disk. One script of 1,628 kB (438 kB gzipped), nearly all Phaser; a 1.6 kB ZzFX chunk; 0.9 kB of CSS; 68 kB of woff2 fonts and 64 kB of woff fallbacks a current browser never fetches. A browser downloads about 508 kB. No Tweakpane code, checked on every `verify`.
- Browser results:
  - `npm run smoke`: 78 of 84 tests pass and 6 are skipped, in 6.5 minutes, with no console or page error in any engine.
  - Per engine, 28 tests: Chromium 28 pass. Firefox 25 pass, 3 skipped. WebKit 25 pass, 3 skipped. The 3 skipped are the same in both: the two tests of the switch to Low, which need a renderer known to be slow, and the dragged-finger test, which needs Chromium's DevTools protocol to send a touch that moves.
  - All three draw with WebGL and bloom. The Canvas fallback test and the Low quality test pass in all three.
  - Touch, in a context with a touch screen: tap to start, a tap parks the pulse on a crystal until it shatters, the pause button and Resume, and buying on the Tree pass in all three engines. A dragged finger moves the pulse and does not scroll the page (Chromium).
  - Served from `/games/plink/` with every request outside that folder refused: passes in all three.
  - Found and fixed by the other engines: a console error in Firefox when the page reloads during an audio resume, an AudioContext that Phaser made and never used, and a 404 for `favicon.ico` in a real browser window.
- `npm run verify` result: passes (exit code 0), run on the commit before this report.
  - check: `tsc --noEmit` clean, Biome clean over 72 files, 303 of 303 unit tests pass in 15 files (293 in 14 at Gate C).
  - sim: `--assert: every target met.`
  - build and bundle: as above.
  - smoke: as above. Screenshots are in `artifacts/` as `m4-*.png`, with Firefox's and WebKit's in `artifacts/firefox/` and `artifacts/webkit/`.
- Acceptance criteria:
  - `npm run verify` passes in all three browser engines, with `sim -- --assert`: yes.
  - `dist/` runs when served from a subfolder: yes, `e2e/subfolder.spec.ts`.
  - The production bundle contains no Tweakpane code: yes, `npm run bundle`.
- Known issues:
  - **The first run is slower than at Gate A, and the balance is tuned to bots.** Both are described under "Final balance".
  - **Late in the game the field is nearly empty.** A maxed player shatters crystals as fast as they appear, so the screen shows a handful at a time (`artifacts/m4-run-late.png` has six), where the field cap says 52. This was true before, at twice the spawn rate; the 10 to 13 per second target halved what appears. Dense Field's "+5 field cap" does little by then.
  - The strong bot wins only one or two runs before the typical one, because both end up limited by the spawn rate, not by skill.
  - Income still jumps when Ruby crystals arrive: 96k on run 15, 332k on run 16 for the typical bot. Gate B's note about this stands.
  - The typical bot's first shatter comes at 1.4 to 1.9 s on average, because it sometimes opens on a Dense. On a Common it is 1.2 s. Pillar 1 asks for 2 seconds.
  - Frame times on real hardware come from one machine. Its integrated graphics are recent; an older laptop will be slower, and I have not measured one.
  - Phaser allocates about 100 kB per frame in the worst case. I saw no cost from it in the frame times, and I cannot change it from the game's side.
  - The switch to Low is once per visit, not once ever: a player on a slow machine who turns High back on is switched again on their next visit.
  - Playwright's WebKit build for Windows has no Web Audio, so sound is untested in WebKit, and Safari itself is untested. Touch is tested by emulation; the game has not been played on a phone or a tablet.
  - Still true from Gate C: late in the game the combo never drops; a win skips the Results screen; the game pauses when the window loses focus; Tree node marks are two letters; the tooltip covers neighbouring nodes; nothing has been heard or judged by eye by me.
  - The debug hook and the worst-case scene are in the production bundle, switched on only by `?debug=1`. That was already so for the hook.
  - `AGENTS.md` does not list the commands this milestone added (`bundle`, `perf`, `profile`) or its new files: `src/view/autoQuality.ts`, `src/debug/worstCase.ts`, `tools/alloc-profile.mjs`, `tools/bundle-report.mjs`, `e2e/perf.spec.ts`, `e2e/quality.spec.ts`, `e2e/touch.spec.ts`, `e2e/subfolder.spec.ts`, `e2e/shots.ts`. `README.md` has the commands. I left `AGENTS.md` alone.
  - `uv.lock` is still in the folder, untracked and untouched.
- Worth looking at in the playthrough:
  - The first run on a fresh save: your shard count, and whether three pulses on a Common feels like waiting.
  - Runs 2 to 5: whether the first purchases are felt. Pulse Power 1 takes a Common back to two pulses.
  - The late game: whether a field that is cleared as it fills still feels like a payoff.
  - How many runs you take to win, and the time on the Win screen, against 15 to 20 runs and 20 to 30 minutes.
  - The Core: it has 50,000 HP now and Core Breaker costs 300,000.

---

## If we fall behind

Cut in this order, logging each cut below: Drones, Giant Pulse, Overtime, Chain Lightning visuals (keep the effect, draw a plain line), Title screen polish.

Never cut: the feel list for hit, shatter and collect; saving; the Core and the Win screen.

## Decision log

| Date | Decision | Why |
|---|---|---|
| 2026-12-22 | Abstract neon crystals; hover with auto-pulse; finite game with an ending | Agreed during planning |
| 2026-12-22 | Development by a CLI agent in a local git repo, with human gates per milestone | Agreed during planning |
| 2026-12-22 | M1: every pinned version installed and typechecked as listed; nothing stepped down | Recorded because AGENTS.md asks for a log entry when a version changes; none did |
| 2026-12-22 | M1: Biome skips `*.md`, and `.gitattributes` keeps working copies on LF | Biome 2.6 reformats Markdown tables, which rewrote the project docs; Biome's formatter also flags the CRLF that git's autocrlf produces on Windows |
| 2026-12-22 | M1: crystals are kept 40 px inside the playfield measured from the crystal's edge, not its centre (SPEC 4.3 updated) | "Kept 40 px inside" reads as the whole crystal; it also keeps the large late-game kinds fully on screen |
| 2026-12-22 | M1: a Volatile blast uses the pulse's overlap test: a crystal is hit when its circle touches the 120 px blast circle (SPEC 4.2 updated) | One hit test for everything, and it matches the ring the player sees |
| 2026-12-22 | M1: a shatter counts toward its own combo, so the first shatter of a chain pays x1.05 (SPEC 4.6 updated) | The drop is paid at the multiplier the HUD shows at that moment |
| 2026-12-22 | M1: the number of pieces in a drop comes from the crystal's base shard value; each piece carries an equal share of the multiplied value (SPEC 4.5 updated) | A kind always breaks into the same number of pieces, and 1.0 against 1.05 cannot flip a piece count |
| 2026-12-22 | M1: pieces cannot be pulled or collected during the 0.25 s scatter; a piece outside the magnet radius stops. New numbers: scatter speed 140 to 320 px/s, magnet acceleration 6,000 px/s² (SPEC 4.5 updated) | The spec gave the scatter time and top speed but not these; the scatter has to be visible to read as a drop |
| 2026-12-22 | M1: the half-speed final second is inside `step`, so 45 s of game time takes 46 s on the clock (SPEC 4.7 updated) | Keeps the game, the tests and the simulation on one definition of game time |
| 2026-12-22 | M1: the first pulse fires 0.40 s into the run; owed spawns build up only while the field is below its cap (SPEC 4.1 and 4.3 updated) | The spec left both open; a Common under the cursor still shatters at 0.8 s |
| 2026-12-22 | M1: compact numbers use three significant digits, rounded down: 1000 is "1.00k", 1,999 is "1.99k" (SPEC 7 updated) | The display never overstates what the player has |
| 2026-12-22 | M1: the Boot scene shows the name and "Click to start" before the first run; there is no Title scene yet | Audio needs a user gesture, and the first run should not start before the player is ready. The Title scene is a Milestone 2 task |
| 2026-12-22 | M1: on Results, Space or Enter starts the next run at once, even mid count-up; a click or any other key only skips the count-up | Pillar 1: restarting takes under 2 seconds |
| 2026-12-22 | M1: `RunStats` and `baseStats()` live in `run.ts`; `stats.ts` arrives with upgrades in Milestone 2 | Milestone 1 has no upgrade levels to derive from |
| 2026-12-22 | M1: `step` reuses one event buffer of 1,024 events per step; anything beyond that is dropped from the view only | No allocation in the hot path. A worst-case step produces far fewer |
| 2026-12-22 | M1: the HUD has its own camera; a thin bar under the combo shows the time left before it resets; M mutes and shows "MUTED (M)". Esc pause waits for the Milestone 2 pause overlay | Shake should not move the numbers; the combo timer is otherwise invisible; three sounds need an off switch |
| 2026-12-22 | M1: one hit sound per pulse that connects, not one per crystal; ZzFX is loaded on the first click | A pulse can hit many crystals at once; ZzFX creates its AudioContext on import, which browsers block before a gesture |
| 2026-12-22 | M1: `npm run sim` is a small real simulation (20 seeds, zero upgrades, a nearest-crystal bot), not a stub; `--assert` is accepted but enforces nothing yet | The gate report needs measured shards from the real rules. The full simulation is a Milestone 2 task |
| 2026-12-22 | M1: `getState()` also returns `field`, `shattered`, `bestCombo`, `ended` and `renderer` | The smoke test aims the pointer at real crystals instead of guessing positions |
| 2026-12-22 | M1: the tuning panel declares the few Tweakpane types it uses | Tweakpane 4's declarations import `@tweakpane/core`, which is not installed, and no new dependency may be added without asking |
| 2026-12-22 | Gate A feedback: shatter shake raised from 2 px to 5 px (SPEC 8 updated). Every other tuned value was left at its starting number | Shane's playtest values. A shatter and a Volatile blast now shake by the same 5 px |
| 2026-12-22 | M2: `m2-meta-content` was branched from the tip of `m1-core-toy` (`2fa46c2`), not from `main` | When Milestone 2 started, `main` and `origin/main` were still at `d1d7536` and held no Milestone 1 code. The agent does not merge to `main`. Once `m1-core-toy` is merged, this branch sits on top of it |
| 2026-12-22 | M2: the game state and its bookkeeping (`newGame`, `bankRun`, `resetProgress`) are in a new `src/rules/game.ts`; `save.ts` only serialises and validates; `src/store.ts` holds the one live state and is the only code that touches browser storage | The simulation banks runs with the same code as the game, so it has to be pure. Rules may not touch storage |
| 2026-12-22 | M2: "Reset progress" wipes the bank, upgrades and stats and keeps the settings (mute, quality, shake) | Settings describe the player's machine and ears, not their progress |
| 2026-12-22 | M2: a save with a sound frame (version 1, a valid bank, a levels object) keeps what can be read: bad levels are dropped and missing stats or settings take defaults. Anything else is a fresh game | SPEC 11 asks for a fresh game from a corrupt save; losing a whole save to one bad field would be harsher than needed |
| 2026-12-22 | M2: "a save exists" on the Title screen means there is progress to lose (a finished run, shards or an upgrade), not that a settings-only save was written | Muting before the first run should not send the player to an empty Tree screen |
| 2026-12-22 | M2: Core Breaker sits on the Tree hub. Root upgrades still connect to the hub; the two requirement lines (Overcharge, Deep Veins) also end there | Its requirements are in opposite branches (Force up-left, Time down-right), so any other spot sends a line across the whole tree |
| 2026-12-22 | M2: a node's glyph is a two-letter mark (`PP`, `QP`, ...) and the name is printed under the node | Symbol characters depend on the fonts a machine has; letters always draw. The glyph is one string per row in the upgrade table, so Milestone 3 can swap in real icons |
| 2026-12-22 | M2: `RunStats` and `baseStats()` moved from `run.ts` to `stats.ts`; what one level of each upgrade does is in `balance.upgrades`, and costs, limits and requirements are in the upgrade table | Planned in Milestone 1. Effect sizes are tunable numbers; the tooltip text reads the same numbers, so it cannot drift from the rules |
| 2026-12-22 | M2: Volatile Seeds multiplies the base Volatile weight by (1 + level) and blast damage by (1 + 0.5 x level): the bonuses add up, they do not compound | "+100%" and "+50%" per level read as additive, like Shard Value and Magnet |
| 2026-12-22 | M2: arcs and drones pick the "nearest" crystal by the distance from the cursor to the crystal's edge, and a crystal is in range when its circle overlaps the range circle (320 px for arcs, 260 px for drones) (SPEC 5 updated) | The same overlap test as the pulse and the blast. Measuring to the edge matters once the Core (radius 110) is on the field: by centre distance a small crystal behind it would count as nearer |
| 2026-12-22 | M2: "outside the pulse radius" for an arc means a crystal this pulse did not hit; each arc strikes a different crystal; a giant pulse's arcs deal 50% of the giant damage (SPEC 5 updated) | "50% of that pulse's damage" and "one arc per level" read this way; two arcs on one crystal would be one arc of double damage |
| 2026-12-22 | M2: drones take turns: with N drones one of them fires every 0.8 / N seconds, so each still fires every 0.8 s. A drone with nothing in range skips its shot (SPEC 5 updated) | Spreads the hits out instead of landing N at once on the same crystal; the damage per second is the same |
| 2026-12-22 | M2: a Gilded crystal that times out is removed with an `Expire` event: no drop, no shatter count, no combo. Overtime time is added at the shatter, so a Gilded shatter on the last step keeps the run going (SPEC 4.2 and 5 unchanged) | "Vanishes with no drop"; the timer rule follows from adding time inside `step` |
| 2026-12-22 | M2: Shockwave uses the pulse's overlap test at 110 px and sends a `Shock` event per shatter | One hit test for everything; the view needs the event to show the upgrade working |
| 2026-12-22 | M2: on Results, Space or Enter now goes to the Tree screen (SPEC 2); on the Tree, Space or Enter is "Go again". This replaces the Milestone 1 rule that Space restarted the run from Results | A restart is two key presses and still well under 2 seconds (measured by the smoke test) |
| 2026-12-22 | M2: a finished run is banked and saved the moment it ends, before the sweep animation and the Results overlay | Closing the tab on the Results screen loses nothing |
| 2026-12-22 | M2: Esc opens the pause overlay from the Tree screen too, and Space or Enter in the overlay resumes. "Reset progress" (Title and overlay) asks for a second click within 4 seconds instead of opening a dialog | The settings should be reachable between runs; a second click is a confirmation with no extra screen |
| 2026-12-22 | M2: the tooltip sits beside the hovered node on the side with more room, so it can cover neighbouring nodes while it shows | There is no free area on the Tree screen large enough for a fixed panel. Milestone 3 lays the screen out |
| 2026-12-22 | M2: Low quality already halves shatter particles and skips the Shockwave ring; bloom does not exist yet. Screen shake Off stops both shakes | The settings are on the pause overlay now, so they should do something. The rest of Quality is Milestone 3 and 4 |
| 2026-12-22 | M2: play seconds count real time in the Run scene (including its Results overlay) and on the Tree screen, not while paused or on the Title screen | This is the "time to win" shown on the Win screen |
| 2026-12-22 | M2: "other crystals do not spawn within 150 px" of the Core is measured from the Core's centre to the other crystal's edge (SPEC 6 updated). The Core does not count toward the field cap | The Core's radius is 110 px, so this leaves a 40 px ring clear around it. A Core that used a field slot would cost the player a crystal |
| 2026-12-22 | M2: a Core break ends the run inside the same `step` (a `CoreBreak` event, then the usual 50% sweep of loose pieces). The Core drops nothing and is not part of the combo or the shatter count. The 1.5 s of slow motion is view only: a white flash and a slowed burst of 200 particles, then the Win screen, with no Results screen in between (SPEC 6 updated) | The rules stay one deterministic step function with no "ending" state; the full Core-break feedback is a Milestone 3 feel-list row |
| 2026-12-22 | M2: on the Win screen, Space or Enter is "Keep playing" (back to the Tree). "New game" asks for a second click, then wipes the save and returns to the Title screen | The primary key should be the choice that cannot lose anything |
| 2026-12-22 | M2: the Core's colour is `#c8f6ff`; it uses three crack overlays, one more below 75%, 50% and 25% HP | SPEC 7 gives no Core colour. A pale version of the accent reads as "the special one" next to the white Prism |
| 2026-12-22 | M2: the simulation's buyer takes Core Breaker as soon as it is affordable, otherwise the cheapest affordable upgrade, until nothing is affordable | "Greedy" with one exception: a player who can afford the goal buys the goal. Without it the buyer would put Core Breaker off until everything cheaper was maxed |
| 2026-12-22 | M2: the simulation's bot scores each spot (a crystal, a loose piece) by the shards it would earn there in the next 2.5 s, minus travel time, and goes to the best one. Weak, typical and strong differ in pointer speed (420, 800, 1,400 px/s), reaction time (0.7, 0.35, 0.12 s), how far they look (320, 520 px, whole field) and aim error (45, 18, 0 px). These are guesses, not measurements of people | "Steers toward the densest cluster" needs a definition of dense; shards per second is the one the player cares about. Gate B can correct the profiles against a real playthrough |
| 2026-12-22 | M2: the bot goes for the Core (parks where the pulse touches it) only in a run where its estimate of pulse and drone damage over the run reaches the Core's HP; otherwise it farms | A player does not spend a run on a Core they cannot break. Arcs and stray pulses still chip the Core in farming runs, which is where the partial percentages come from |
| 2026-12-22 | M2: simulation targets are judged on the median of 5 playthroughs per bot. "Upgrades affordable after the first run" is counted as purchases the buyer makes; "late-game shatter rate" is the mean of the last three runs before the Core attempt; "nothing affordable" is counted before buying | SPEC 10 names the targets but not how to measure them |
| 2026-12-22 | M2: `npm run sim` reports every SPEC 10 target as ok or MISS and exits 0; `--assert` exits 1 on a miss. `verify` runs it without `--assert` until Milestone 4 | PLAN: `--assert` joins `verify` in Milestone 4, after tuning |
| 2026-12-22 | Gate B feedback: the Tree's text is larger and brighter, locked requirements take two lines, five nodes moved 10 px, and `roundPixels` is on for the whole game. The 1280x720 render size is unchanged | Shane's note: the tree is readable but fuzzy. The blur comes from the browser stretching a 1280x720 canvas; bigger text survives that better. Drawing at a higher resolution is a larger change and is a question for Shane |
| 2026-12-22 | M3: `m3-feel-look` was branched from the tip of `m2-meta-content` (`c401c77`), not from `main` | `origin/main` held Milestone 2 up to the gate report but not the Gate B feedback commit. Same handling as at the start of Milestone 2; the agent does not merge to `main` |
| 2026-12-22 | M3: only the render-size task is done. The rest of Milestone 3 has not been started | Shane answered the render-size question; the Milestone 3 kickoff has not been given |
| 2026-12-22 | M3: High quality draws the game at the window's size. The canvas is 1280x720 times a render scale: window scale times device pixel ratio, rounded up to the next 0.25, at most 2, with a tolerance of 0.08 so a window just past a step does not pay for the next one. Low quality is always 1. Numbers are in `balance.render` (SPEC 3 and 13 updated) | Shane's answer: Option B, tied to Quality. Steps keep the canvas from being resized on every pixel of a window drag; rounding up means the browser shrinks the canvas, which stays sharp; the cap of 2 bounds the cost at four times the pixels |
| 2026-12-22 | M3: how it is built. The Phaser game size is the canvas size; every camera zooms by the render scale from its top-left corner, so scenes still lay out on 1280x720 from `balance.field`. Each scene calls `fitScene(this)` at the end of `create`, which also re-renders its text at the render scale. A window resize or a Quality change resizes the canvas and refits every live scene. The Run scene divides the pointer position by the render scale before it reaches the rules | Phaser 4 has no resolution setting; a larger game size is the documented way. The rules, the tests and the simulation are untouched: they never saw canvas pixels |
| 2026-12-22 | M3: generated textures are drawn at twice their game size (`TEXTURE_SCALE`) and shown at half scale, at every render scale | Drawn once at boot, they stay sharp up to the cap without being redrawn when the window changes. The largest, the Core, is 510x510 pixels |
| 2026-12-22 | M3: the `AGENTS.md` rule "Set `width: 1280` and `height: 720` explicitly, and position from `this.scale.width`" is replaced by a rule to lay out from `balance.field`, convert pointer positions, call `fitScene`, and draw textures at `TEXTURE_SCALE` | The old rule cannot hold once the canvas is larger than the layout. Shane chose the option knowing it touched this rule |
| 2026-12-22 | M3: frame time by canvas size, late-game upgrades, pointer sweeping for 10 s, in headless Chromium on software WebGL (SwiftShader): 17.1 ms mean at 1280x720, 30.6 ms at 1920x1080, 51.4 ms at 2560x1440 | Software rendering pays for every pixel on the CPU, so this shows the cost grows with the canvas, not what a real GPU does. Until the automatic switch to Low exists (a Milestone 4 task), a slow machine in a large window has to be set to Low by hand in the pause overlay |
| 2026-12-22 | M3 kickoff: work continues on the existing `m3-feel-look` branch. It was already at the same commit as local `main` (`4e0677d`), so this is the branch from `main` the kickoff asks for | The branch was made for the render-size task before the kickoff. `main` held all of Milestone 2 plus that task. `origin/main` is two commits behind local `main`; the agent does not push |
| 2026-12-22 | M3: each sound plays at most once per rule step. A pulse makes one sound: the crit click if any hit crit, else the hit click, else the soft tick when it hit nothing. The shatter sound takes the highest combo of the step for its pitch | A late-game step holds dozens of hits and shatters. One click per crystal would be noise, and SPEC 8 already asks for at most one shatter sound per 40 ms |
| 2026-12-22 | M3: the combo chime climbs a major scale, one note per 10 combo, and tops out an octave up at combo 80 | "Rising chime". Scale notes stay in tune with each other where plain semitone steps would not |
| 2026-12-22 | M3: damage numbers are BitmapText from a font drawn at boot out of the number font (digits, `.`, `k`, `M`, `B`, `T`), white and gold, with a dark outline. A crit that finds all 40 in use takes the oldest ordinary number; an ordinary hit is dropped. `formatDamage` keeps one decimal under 10 (0.5, 2.5) | A Text redraws a canvas and uploads a texture on every change; one late-game pulse can ask for 30 numbers. Half a point of damage is common early (arcs and drones deal 50%) |
| 2026-12-22 | M3: a Chain Lightning arc is one of three jagged line textures, stretched and turned from the cursor to the target, mirrored at random. A drone shot is a straight one | Nothing is built per arc, so a full field of arcs allocates nothing. Three shapes, mirrored and stretched to different lengths, do not look stamped |
| 2026-12-22 | M3: a pulled shard piece turns to the cursor and stretches with its speed, up to four times its length. A pickup flashes a small glow at the cursor | "Piece streaks into the cursor" without a trail of extra sprites |
| 2026-12-22 | M3: when the Core loses a quarter of its HP it throws 24 chips, glows, sends out a ring and shakes the screen by the blast amount, as well as gaining the crack | "Cracks grow at thresholds" should be noticed in the middle of a busy field |
| 2026-12-22 | M3: Core break. Every camera flashes white for 600 ms, the field shakes 14 px, 240 particles go out in one large blast and four smaller ones, and the field plays at 30% speed, easing back to full speed over the last 40% of the 1.5 s. The field is not dimmed as it is at time-up. Numbers are in `balance.feel` (SPEC 8 updated) | SPEC 6 makes the slow motion view only: the run has already ended, so only what is drawn is slowed. A dimmed field would shade the explosion |
| 2026-12-22 | M3: the particle cap of 600 is split between three emitters: 390 shatter sparks, 60 sparkles, 150 for the Core explosion | One emitter can only have one speed and life range; the three effects need different ones. The split keeps the total at the SPEC 13 cap |
| 2026-12-22 | M3: on the Tree, the bank counts toward its new value at 9 times the remaining gap per second (about a third of a second), and a light runs from each requirement, or from the hub, to the bought node in 220 ms | "A line of light runs to it, bank counts down" |
| 2026-12-22 | M3: a crystal texture is a gradient-filled polygon whose one facet line splits it into a lit face and a shaded face, with a bright rim and a white sliver on its most lit corner. Extras come from the crystal table, not from kind names: a kind that blasts gets a hot centre, a kind with a lifetime gets a star, and the Core gets a bright heart | SPEC 7 asks for a polygon with one inner facet line; two faces make that line read as a cut. Reading the table keeps "a new crystal kind needs no scene change" true |
| 2026-12-22 | M3: `shimmer` is a new view-only flag in the crystal table, set on the Prism. A shimmering crystal goes once round the hue wheel in 6 s, pale on the crystal (30% saturation) and stronger on its glow (70%), each one starting at a different hue | "White with a slow hue cycle" (SPEC 7). Pale keeps it reading as the white kind |
| 2026-12-22 | M3: every glow breathes a little (alpha 0.36 to 0.56) on its own beat, faster on a kind that blasts. The cursor has a small glow of its own | A still field looked flat; a Volatile should look unstable; the cursor has to be easy to find in a busy field |
| 2026-12-22 | M3: one backdrop texture, dark space that is a little lighter in the middle with 170 faint stars, is behind the Title, Run, Tree and Win screens. It is drawn at 1x, not at twice the size like the other textures; in the Run scene it reaches 24 px past each edge | "Dark space" (SPEC 7). Everything in it is soft, so the larger size would only cost memory. The overscan keeps a screen shake from showing a bare border |
| 2026-12-22 | M3: bloom is `Phaser.Actions.AddEffectBloom` on the playfield camera of the Run scene only, behind `renderer.type === Phaser.WEBGL`, and switched by Quality through `parallelFilters.active`. Threshold 0.6, blur 1.5 game px (times the render scale), strength 0.7, in `balance.feel` (SPEC 7 updated) | The HUD has its own camera, so its numbers stay crisp. The other screens are mostly text, where bloom costs readability |
| 2026-12-22 | M3: the bloom blur is one step at Phaser's highest blur quality (13 samples), not the action's default of four steps at the lowest. Measured in headless Chromium on software WebGL (SwiftShader) at 1280x720: no bloom 59 fps; four steps 10 to 12 fps; one low-quality step with a 6 px radius 27 fps but with visible ghost copies of every crystal; one high-quality step about 21 fps with a smooth glow | Each step is two more passes over the whole canvas, which is up to 2560x1440. One step with many samples close together is the cheapest setting that still looks like a glow. A real GPU will be far quicker than these numbers; they show the relative cost |
| 2026-12-22 | M3: smoke tests that drive a run now wait on game time, not on the wall clock. "Plays 10 seconds" plays until the run timer has dropped by 10 s (it gives up after 45 s), and the wait for a Common crystal to shatter went from 8 s to 30 s. Every assertion is unchanged or tighter (time left must now be at most 35 s, not under 40 s) | With bloom on, the software renderer the tests use holds about 21 fps at 1280x720 and 9 fps at 1920x1080. Phaser also caps the frame delta at 1/60 s for its first 120 frames. So the game runs slower than the clock there, and a wall-clock budget measured the renderer, not the game. I did not turn bloom off for the tests: they should run the default path |
| 2026-12-22 | M3: the fonts are the Latin subsets of Rajdhani 500, 600 and 700 and JetBrains Mono 700, imported from Fontsource in `src/view/fonts.ts`. The Boot scene waits for them, for 3 s at most, before any screen or the number font is made. The build gains 68 kB of woff2 files (and 64 kB of woff fallbacks that a current browser never fetches) | A Phaser Text keeps the font it was first drawn with, so the fonts have to be in first. The game uses only Latin text and these four weights. If the fonts fail, the game still starts in the fallback fonts |
| 2026-12-22 | M3: every Text is made from one of four styles in `src/view/ui.ts` (heading, label, body, number), and panels and buttons come from the same file. A button lights up under the pointer and acts on release | One place decides fonts, weights and the look of a button, so the six screens match |
| 2026-12-22 | M3: HUD strip. Mute and pause are round icon buttons at the right end (SPEC 7); the mute icon turns into a red crossed-out speaker and replaces the "MUTED (M)" label. "COMBO n" sits under the multiplier, which now grows by 32% at the cap, not 45%, plus 28% for a moment at each 10 combo | SPEC 7 lists mute and pause in the strip. At 45% the multiplier covered its own label |
| 2026-12-22 | M3: Title screen. The name is in two colours (the plinks in the pulse colour, BOOM in the blast colour), with one line under it: "Sweep the pulse through the crystals. Bank the shards. Break the Core." Ten crystals drift round the edge, and the keys (M, Esc) are listed bottom left. "Reset progress" is a button in the same place as before | SPEC 2 asks for the name and "Click to start". One sentence says what the game is without a tutorial; the wording is a first draft for Shane to change |
| 2026-12-22 | M3: Tree screen. The hint moved from bottom left to under the "UPGRADES" title; each branch has its name (FORCE, REACH, FORTUNE, TIME) in its colour toward its corner; a locked node's requirement is in the label font, and costs stay in the number font. Node marks are still two letters | The branch names answer "what is this group for" at a glance. The bottom left is now free. Drawing 21 icons in code is a larger job than this milestone has room for; it is listed under Known issues |
| 2026-12-22 | M3: Results says "SHARDS BANKED" over the count and has an "UPGRADES" button; the pause rows read "SOUND ON", "QUALITY HIGH", "SCREEN SHAKE ON"; the Win screen puts the four stats in one panel and marks "New game" with "wipes your save" | The run total is already in the bank when Results opens (a Milestone 2 decision), and the label now says so. Each row shows the state it is in |
| 2026-12-22 | M3: 15 sounds, one per Audio cell of the feel list, are ZzFX parameter rows in `src/audio/sounds.ts`, each with its pitch spread and its shortest gap between two plays (40 ms for the shatter, as SPEC 8 says). Loudness per sound is in `balance.feel.volumes`. All are built with ZzFX randomness 0 | The table is data, like crystals and upgrades. A unit test builds every sound and checks that it is finite, audible and does not clip, which is as far as a test can go: I cannot hear them |
| 2026-12-22 | M3: ZzFX builds the samples, and `src/audio/sfx.ts` plays them: each sound is put into an AudioBuffer once and has its own gain node, and all of them go through one master gain. Mute sets the master gain to 0 | `ZZFX.playSamples` copies the samples into a new buffer and makes two more nodes on every play, up to 25 times a second late in the game. Closing the master gain also cuts a sound that is still ringing, such as the 1.6 s Core break |
| 2026-12-22 | M3: M mutes on every screen, not only in a run. The Title and Win screens say "M  sound on" or "off" bottom left; the Tree shows "MUTED (M)"; the HUD has the mute button; the pause overlay has its row | SPEC 3 lists M with the other keys, with no screen named |
| 2026-12-22 | M3: the debug hook's `getState()` also reports `quality`, `bloom`, `muted`, `audio` (ready, sounds started), `particles` and `damageNumbers` | So the smoke tests can check the bloom guard, the mute setting and that sound really plays in the built game |
| 2026-12-22 | M3: every screen shake goes through one function in the Run scene, which checks the Screen shake setting: shatter, Volatile blast, Core crack and Core break. The debug hook counts shakes, and a smoke test checks the count stops with the setting off. The node shake on a refused purchase is not a screen shake and is not affected | "Screen shake respects the setting" (SPEC 8). One function is how the next shake that gets added is covered too |
| 2026-12-22 | M3: number audit. Every shard count, cost, crystal count, combo count and run count on screen goes through `formatNumber`, damage numbers through `formatDamage`, and the time to win through the new `formatClock` (12:34, or 1:02:03 from one hour). Left as they are: percentages, upgrade levels, the combo multiplier (two decimals, at most x4.50) and the effect sizes in tooltips, which never reach 1,000 | "Compact number formatting everywhere". The Win screen built its own clock; it is in `src/rules/format.ts` now, with a unit test |
| 2026-12-22 | M3: the tuning panel has a slider for every value in `balance.feel`, 47 sliders in 11 folders: shake, particles, flash and squash, rings and arcs, damage numbers, bloom, Core break, and sound (master volume, the pitch ramp and one volume per sound). "Copy as JSON" now copies the whole of `feel` with the run values, in the shape of `balance`; a unit test checks that shape | Gate C asks whether anything is too loud, too busy or too shaky, and each of those now has a number Shane can move and send back |
| 2026-12-22 | M3: the tuning panel moved from the top right to the bottom left, starts folded to its title bar, grows upward and scrolls. The backquote key hides and shows it (SPEC 12 updated) | Top right is where the mute and pause buttons and "CORE BEST" are. The bottom left of every screen has no control; on the Title and Win screens the folded bar covers the key hint, which is what the backquote key is for |
| 2026-12-22 | M3: the smoke tests save `m3-title.png`, `m3-run-early.png`, `m3-run-late.png`, `m3-tree.png`, `m3-tree-late.png`, `m3-win.png`, and also `m3-results.png`, `m3-pause.png`, `m3-core.png`, `m3-run-1080p.png`, `m3-tree-1080p.png`, `m3-pause-low.png`, `m3-low-quality.png` and `m3-canvas-fallback.png`. The late run is a new test: every upgrade at its maximum except Core Breaker, a scripted pointer for 6 s of game time, and a check that live particles stay at or under 600 and damage numbers at or under 40 | The task asks for five screenshots; the late run is also the first test of the SPEC 13 caps in the real build |
| 2026-12-22 | M3: I deleted the seven `m2-*.png` files in `artifacts/` | The smoke tests wrote to those names until this task, so my runs today had overwritten them with Milestone 3 pictures under Milestone 2 names. `artifacts/` is not in git; `npm run smoke` on `m2-meta-content` makes the originals again |
| 2026-12-22 | M3: frame time at the gate, late-game upgrades, pointer circling for 10 s, headless Chromium on software WebGL (SwiftShader). High: 57.3 ms mean at 1280x720, 123.6 ms at 1920x1080, 230.9 ms at 2560x1440. Low: 22.7 ms in a 1280x720 window, 27.3 ms in a 1920x1080 one. Before this milestone's effects and bloom: 17.1, 30.6 and 51.4 ms | Software rendering pays for every pixel of every pass on the CPU, so bloom is most of the High cost there. It shows the relative cost, not what a GPU does. The automatic switch to Low is a Milestone 4 task; until then a slow machine has to be set to Low by hand |
| 2026-12-22 | M3: the rule for which hits show a damage number is `showsDamageNumber()` in `src/view/feedback.ts`, a pure function with a unit test; the share (10%) is `balance.feel.damageNumberShare` | It is one of the three shared rules of SPEC 8 and the only one that had no test |
| 2026-12-22 | M4: `m4-ship` was branched from `main` at `334d396`, which is also the tip of `m3-feel-look` and of `origin/main` | The kickoff says Milestone 3 is merged; after a fetch it was. Nothing to work around this time |
| 2026-12-22 | M4: the balance is tuned to the three simulation bots as they were built in Milestone 2. The bots and the way each target is measured were not changed | The task is to make the game hit the targets, not the yardstick. The bots are still guesses at players: if a real first run on a fresh save scores far from 30 to 45 shards, the bots are what is wrong and the numbers want another pass |
| 2026-12-22 | M4: Common HP 2 to 3, Dense shards 6 to 4, field cap 14 to 12 (SPEC 4.2, 4.3 and 10 updated). First-run shards for the typical bot went from 64 to about 40 | Every starting kind paid 0.4 to 0.5 shards per point of damage, and a run is pulse-limited, so only less pay per pulse lowers the first run: a lower combo step gave 57, a sparser field 53. A Common cannot pay less than 1 shard, so it takes one more pulse. This slows the zero-upgrade run that Gate A accepted: a Common now takes 1.2 s under the pulse, and 0.8 s again after the first level of Pulse Power |
| 2026-12-22 | M4: Quick Pulse base cost 20 to 25 and Pulse Power growth 1.9 to 2.0 | After Pulse Power (12) and Wide Pulse (15) the next cheapest purchase is now 24, so a third purchase needs 51 shards. First runs range from 32 to 47 over 12 seeds; at 47 the old costs allowed a third |
| 2026-12-22 | M4: Dense Field multiplies the spawn rate by 1.08 per level, not 1.2. Late-game shatter rate went from 21.8 to 11.4 per second | Late in the game the player clears the field as it fills, so the shatter rate is the spawn rate: 3 x 1.2^8 doubled below half the cap is 25.8 per second. 3 x 1.08^8 doubled is 11.1 |
| 2026-12-22 | M4: every cost growth factor is lower (about 80% of its distance above 1, rounded to one decimal), Deep Veins growth 18 to 12, Core Breaker 600,000 to 300,000, Core HP 75,000 to 50,000. Runs to win: weak 21, typical 18, strong 16 or 17 | The two changes above slowed the start and halved late-game income, which moved the wins to runs 27, 23 and 21. The spec's order of levers puts cost growth first and the Core second. Core cost and HP made no difference between 250,000 and 300,000 or between 40,000 and 50,000: Deep Veins 2 is what gates Core Breaker for the cheapest-first buyer |
| 2026-12-22 | M4: `npm run sim` takes `--set path=value` (`spawn.rate`, `crystal.dense.shards`, `upgrade.power.growth`) to try a number without editing a table, and prints the range of first-run shards | Each tuning step above was a batch of simulations run side by side; editing three tables per try was the slow part |
| 2026-12-22 | M4: 69 unit tests pinned the old numbers or used them as fixtures. Spec-table tests now pin the new literals; fixture tests keep their scenario with a changed input (for example pulse damage 3, not 2, to shatter a Common in one pulse). No test was removed and no tolerance loosened; the count is still 293 | The numbers are the spec's, and the spec changed in the same commit. Three smoke-test pins (12 starting crystals, 52 at the maximum, Core HP 50,000) changed the same way |
| 2026-12-22 | M4: the SPEC 13 worst case stays at 54 crystals although the largest field is now 52 and the Core | The budget should not shrink because a number was tuned; 54 is still more than the game can show |
| 2026-12-22 | M4: the worst-case scene is `window.__plinkplinkboom.worstCase()`. It starts a run with every upgrade at its maximum except Core Breaker and, after every frame's rule steps, tops the run up to 54 crystals, 400 shard pieces (worth nothing) and every particle slot, and holds the timer at 20 s or more. The Run scene never banks or saves that run. The top-up is in `src/debug/worstCase.ts`; `placePiece` in `run.ts` is new, beside `placeCrystal` | A maxed player clears a field in a second, so a field set up once is not the worst case a moment later. Topping up after the steps means the full load is what gets drawn. 54 is two more than the upgrades can reach, as SPEC 13 asks |
| 2026-12-22 | M4: frame times come from `npm run perf` (`e2e/perf.spec.ts`, a Playwright project of its own, not part of `smoke`): the worst-case scene for 8 s in four window and Quality settings, timed between animation frames in the page. `PERF_GPU=1` runs it in a window on the machine's graphics card; `PERF_UNCAPPED=1` also lifts the display's frame cap | Headless Chromium draws in software, which says nothing about the 60 fps budget. The same test on real hardware does |
| 2026-12-22 | M4: worst-case frame times. Software WebGL (SwiftShader): 64.3 ms mean at 1280x720 High, 48.2 ms Low; 129.1 ms at 1920x1080 High, 51.3 ms Low. AMD Radeon 880M integrated graphics, 165 Hz display: 6.1 ms mean and 6.2 to 6.3 ms at the 95th percentile in all four settings, which is the display's refresh interval. With the frame cap lifted the mean is 0.9 ms at 1280x720 High and 1.8 ms at 1920x1080 High | SPEC 13 asks for 60 fps at 1280x720 on integrated graphics. On this one machine the worst case holds 165. The uncapped figure is mostly the main thread's cost per frame: the graphics card finishes its work later, so it shows headroom, not an exact frame cost |
| 2026-12-22 | M4: the automatic switch to Low. During a run on High quality the frame rate is averaged over each second from the loop's raw frame time; three seconds in a row under 45 switch to Low, save the setting, resize the canvas and show "Quality set to Low to keep the game smooth. Press Esc to change it back." under the HUD strip for 8 s. One good second starts the count again; a frame over 1 s is ignored. It happens at most once per page visit, and never while the setting is already Low. The numbers are `balance.perf`; the rule is `src/view/autoQuality.ts`, a pure function with unit tests (SPEC 13 updated) | "If the average frame rate stays under 45 for 3 seconds, switch to Low once and say so on screen." Per-second averages make "stays under" testable and stop one hitch or a background tab from costing the player their setting. Once per visit, not once ever: the save has no field for it, and a player who goes back to High is not overruled again in that visit |
| 2026-12-22 | M4: the smoke tests open the page with `?debug=1&autoquality=off`, which the debug hook reads to hold the Quality setting. Two new smoke tests (`e2e/quality.spec.ts`, Chromium only) cover the switch itself: a 1920x1080 window with the worst-case scene switches to Low once and stays on High when the player turns it back, and with `autoquality=off` it never switches | The software renderer the tests use is far under 45 fps on High, so every test would otherwise be switched to Low after 3 s and stop testing bloom and the large canvas. Milestone 3 flagged this. The switch needs a renderer known to be slow, which only headless Chromium is |
| 2026-12-22 | M4: `index.html` has an inline SVG favicon | In a real browser window the page asked the host for `/favicon.ico` and logged a 404 error in the console. Found by the frame-time test, which fails on any console error |
| 2026-12-22 | M4: `npm run profile` (`tools/alloc-profile.mjs`) starts a dev server, runs the worst-case scene in headless Chromium for 10 s and samples every allocation with the browser's heap profiler (one sample per 256 bytes, collected objects included). It prints bytes per frame by part of the project, the top functions, and every function of the game itself. `PERF_GPU=1` runs it in a window on the graphics card | "Check that nothing allocates" needs a measurement that can be run again. The dev server keeps source file names and lines. At the software renderer's 15 frames a second the browser never fully compiles the hot functions, so that run shows more number allocations than a player's browser makes; the graphics-card run at 165 frames a second is the one to read |
| 2026-12-22 | M4: allocation profile, worst-case scene, graphics card, before any fix: 120.9 kB per frame in total. Phaser 115.8 kB, the view (`src/view`) 2.4 kB, the rules 272 B, the scenes 117 B, audio 31 B. I read every function of the game on the list: none makes an object, an array or a closure per frame or per step. What they allocate is the browser boxing a fractional number when it is stored in an object field or passed to a Phaser setter | The rule in AGENTS.md is about objects, arrays and closures in `update` and `step`. Number boxing cannot be written away in TypeScript without moving the run state into typed arrays, which is a rewrite of `run.ts` for 272 bytes a frame |
| 2026-12-22 | M4: fix 1. Each damage number is a BitmapText inside a Container, and the Container is what moves, grows and fades. `GetBitmapTextSize` was 13.2 kB per frame and is gone from the profile | A BitmapText measures its text again whenever its own scale differs from the last measurement, and the measurement builds new arrays and objects. The pop-in changed the scale of up to 40 numbers every frame. This was the only real per-frame object allocation the game caused |
| 2026-12-22 | M4: fix 2. A crystal and its glow are given a scale only when it differs from the last one, so a crystal at rest is left alone. `updateCrystals` went from 1,263 to 846 B per frame | 54 crystals, two `setScale` calls each, every frame, almost always with the same value |
| 2026-12-22 | M4: after both fixes: 104.5 kB per frame in total. Phaser 99.8 kB, the view 2.1 kB, the rules 285 B, the scenes 127 B, audio 29 B. Not fixed: the Phaser share. It is the renderer reading each sprite's scale, alpha and matrix every frame (about 1,100 sprites and particles in this scene), and the bloom pass. At 60 frames a second that is about 6 MB of short-lived numbers per second | It is inside Phaser 4.3.0, on every drawn object. The frame-time test on the same graphics card shows no cost from it: 6.1 ms mean, 6.2 ms at the 95th percentile, one 24 ms frame in 32 s |
| 2026-12-22 | M4: `npm run smoke` runs every smoke test in Chromium, Firefox and WebKit (three Playwright projects). I installed the Firefox and WebKit builds that belong to the pinned Playwright 1.66.1 with `npx playwright install firefox webkit`; a new checkout needs the same once | The acceptance criterion is `verify` in all three engines. The browser builds are part of the pinned test tool, not a new dependency |
| 2026-12-22 | M4: screenshots go through `shot()` in `e2e/shots.ts`: Chromium's into `artifacts/`, Firefox's and WebKit's into `artifacts/firefox/` and `artifacts/webkit/` | Three engines saving to one file name would leave only the last one's picture |
| 2026-12-22 | M4: the two smoke tests that count sounds ask the browser whether it has Web Audio. Where it has, they are unchanged. Where it has none, the first checks that the run went through with no sound and no error, and the mute test still checks the M key, the HUD button and that the setting survives a reload | Playwright's WebKit build for Windows has no `AudioContext` at all, so the game takes its no-sound path there ("Audio is unavailable", a warning). That path is real and worth a test. Safari itself has Web Audio; sound in Safari is not tested by anything here |
| 2026-12-22 | M4: the game config sets `audio: { noAudio: true }` | The sounds are ZzFX buffers played by `sfx.ts`. Phaser's own sound manager was still making a second AudioContext at boot, which Firefox blocks with a warning |
| 2026-12-22 | M4: `resumeAudio()` catches a rejected `resume()` | Found by the Firefox run: a resume still pending when the page reloads is rejected, and Firefox logged "InvalidStateError: Navigated away from page" as an error once in three runs. The next gesture resumes again, so there is nothing to handle |
| 2026-12-22 | M4: touch input is covered by `e2e/touch.spec.ts`, in a browser context with a touch screen. In all three engines: a tap starts the game, a tap on a crystal parks the pulse there until it shatters and its shards come in, the HUD pause button and Resume work by tap, and a tap on a Tree node buys one level. In Chromium only: a finger dragged across the field moves the pulse with it and does not scroll the page. Nothing in the game had to change | SPEC 3: input is the pointer position, by mouse move or touch drag. Only Chromium's DevTools protocol can send a touch that moves. These are emulated touches on a desktop browser; the game has not been played on a phone or a tablet |
| 2026-12-22 | M4: `e2e/subfolder.spec.ts` serves the build under `/games/plink/` and fails every request outside that folder, in all three engines. The page boots, the fonts load, a run starts and the ZzFX chunk is fetched on demand | `vite.config.ts` has had `base: './'` since Milestone 1, but nothing proved it. Serving the same files under a second address would prove nothing either: a path from the site root would still find its file. Refusing everything outside the folder is what makes one absolute path break the test |
| 2026-12-22 | M4: `npm run bundle` (`tools/bundle-report.mjs`) lists every file of `dist/` with its size and gzipped size, and fails when the build holds Tweakpane code (the library's name, its `tp-` CSS classes, the panel's "Copy as JSON"), when `index.html` points at a path from the site root, or when it fetches from another host. `verify` runs it after `build` | The acceptance criterion "the production bundle contains no Tweakpane code" becomes a check that runs before every gate, and the bundle size a number that is printed, not copied from Vite's output by hand |
| 2026-12-22 | M4: `verify` is now `check`, `sim -- --assert`, `build`, `bundle`, `smoke`. `perf` and `profile` are separate commands and not part of it | They measure and print; they decide nothing, and the frame-time run on the graphics card opens a window |
| 2026-12-22 | M4: `README.md` covers how to play, run, build and host, the commands, and where things are. The hosting part names kinds of host but no account, address or deploy command | Shipping is Shane's call. The file says what a static host needs (the contents of `dist/`, served over http, `index.html` not cached for long) and leaves the choice of host open |
| 2026-12-22 | M4: the smoke tests save their screenshots as `m4-*.png`. I deleted the `m3-*.png` files in `artifacts/` | As at Milestone 3: this milestone's test runs had overwritten them with pictures of the tuned game under Milestone 3 names. `artifacts/` is not in git; `npm run smoke` on `m3-feel-look` makes the originals again |

## Questions for Shane

_None open._

Answered:

1. **Should the game be drawn at more than 1280x720, so it stays sharp in a large window?** (Raised at Gate B, 2026-12-22.) **Answer, 2026-12-22: Option B, tied to Quality.** Built as the first task of Milestone 3; see the Decision log.
   - Today the game is drawn at 1280x720 and the browser stretches it. Phaser 4 has no resolution setting; its guide says the way to look sharp is to make the game size itself larger than the size it is shown at.
   - Option A, leave it. Nothing to build. Everything is soft in a window larger than 1280x720, text most of all.
   - Option B, draw at the window's size (for example 1920x1080) with the cameras zoomed so game positions stay 1280x720. It touches: the `AGENTS.md` rule "Set `width: 1280` and `height: 720` explicitly, and position from `this.scale.width`"; every scene's layout; the generated textures and all text, which would be made at the larger size; and the pointer position handed to the rules. A 1920x1080 canvas has 2.25 times the pixels to fill, against the SPEC 13 budget of 60 fps at 1280x720 on integrated graphics. Low quality could keep 1280x720.
   - My recommendation is B, tied to the Quality setting, as the first task of Milestone 3. That is an estimate: I have not built or measured it.
