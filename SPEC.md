# Plink, Plink, Boom: game spec

"Plink, Plink, Boom" is a working title. This file is the design source of truth. If code and spec disagree, fix the code, or change the spec in the same commit and record why in the Decision log in `PLAN.md`.

Every number in this file lives in the tables under `src/rules` (`balance.ts`, `crystals.ts`, `upgrades.ts`). Milestone 4 tuned them against the simulation; section 10 lists what changed.

## 1. The game in brief

Plink, Plink, Boom is a short incremental arcade game for desktop browsers. Your cursor emits a damage pulse. You sweep it through a field of crystals for 45 seconds, collect the shards they drop, spend the shards on a skill tree, and go again. The game ends when you are strong enough to break the Core inside a single run.

Design pillars, in priority order:

1. **Instant.** No tutorial. The first crystal shatters within 2 seconds of the first run. Restarting takes under 2 seconds.
2. **Every action answers back.** Each hit, shatter, pickup and purchase has visible and audible feedback (section 8).
3. **Every run ends with something to buy.** No run ends without an affordable upgrade, except while saving for the Core.
4. **Finite.** A full playthrough takes 15 to 20 runs and 20 to 30 minutes.
5. **Runs anywhere.** 60 fps at 1280x720 on integrated graphics.

Not in this game: accounts, leaderboards, monetisation, localisation, a mobile-first layout.

## 2. Screens and flow

```
Title -> Run -> Results -> Tree -> Run -> ... -> Win
```

| Screen | Purpose | Primary action (Space or Enter) |
|---|---|---|
| Title | Name, "Click to start" (this click also unlocks audio), "Reset progress" if a save exists | Start the first run, or go to Tree if a save exists |
| Run | The 45-second arcade loop | None; Esc pauses |
| Results | Overlay on the frozen field: shards earned (count-up of at most 1.2 s, any input skips it), crystals shattered, best combo, "new best" flag | Go to Tree |
| Tree | Spend shards | "Go again" starts a run |
| Win | Shown when the Core breaks: time to win, runs, total shards, best combo | "New game" (confirm, wipes the save) or "Keep playing" |

Pause overlay (Esc, or the tab losing focus): Resume, Mute, Quality (High or Low), Screen shake (On or Off), Reset progress (confirm).

## 3. Canvas and input

- Logical size 1280x720, scaled to fit the window and centred, keeping the aspect ratio. Every position, size and input in this file is in these 1280x720 game pixels.
- On High quality the game is drawn at about the size it is shown at, so it stays sharp in a large window. The canvas is 1280x720 times a render scale: the window's scale times the device pixel ratio, rounded up to the next 0.25, from 1 up to at most 2 (a 2560x1440 canvas). A window less than 0.08 past a step stays on that step. A 1920x1080 window gives 1.5.
- On Low quality the canvas is always 1280x720 and the browser stretches it.
- The render scale follows the window and the Quality setting while the game runs.
- The top 80 px is the HUD strip. The playfield is the remaining 1280x640, with crystals kept 40 px inside its edges.
- Input is the pointer position only (mouse move, or touch drag). The pulse centre follows the pointer exactly, with no smoothing. There is no click-to-attack.
- Keys: Space or Enter for the primary action, Esc to pause, M to mute.

## 4. Run rules

### 4.1 Pulse

- The pulse fires automatically every **0.40 s**. The first pulse fires 0.40 s into the run.
- It deals **1 damage** to every crystal whose circle overlaps the pulse circle (distance between centres <= pulse radius + crystal radius).
- Base pulse radius is **70 px**.
- Crit is rolled per crystal per hit. Base chance 0%, base multiplier x2.
- Hit damage = pulse damage x (2 if the pulse is giant) x (crit multiplier if it crits).

### 4.2 Crystals

| Kind | HP | Shards | Spawn weight | Radius | Notes |
|---|---|---|---|---|---|
| Common | 3 | 1 | 70 | 16 px | |
| Dense | 14 | 4 | 20 | 24 px | |
| Volatile | 6 | 2 | 10 | 18 px | On shatter, deals 3 x pulse damage to crystals within 120 px (a crystal is within range when its circle overlaps the blast circle, the same test as the pulse) |
| Gilded | 10 | 30 | see Gilded Veins | 20 px | Lives 4 s, blinks in its last second, then vanishes with no drop |
| Amethyst | 60 | 30 | 14 | 30 px | Unlocked by Deep Veins 1 |
| Ruby | 400 | 240 | 10 | 36 px | Unlocked by Deep Veins 2 |
| Prism | 2,500 | 1,800 | 7 | 44 px | Unlocked by Deep Veins 3 |
| Core | 50,000 | none | none | 110 px | See section 6 |

### 4.3 Spawning

- The run starts with the field filled to its cap.
- Field cap is **12** crystals. While below the cap, crystals spawn at **3 per second**. Spawns only build up while the field is below the cap, so a full field owes nothing.
- While the field is below half its cap, the spawn rate doubles. The field should never sit empty for more than a second.
- Each spawn picks a kind by weight among unlocked kinds. Before that, it rolls the gilded chance; on success the spawn is a Gilded crystal.
- Position is uniform random in the playfield, with the whole crystal at least 40 px inside its edges (so the centre is 40 px + radius from an edge), and at least (radius A + radius B + 8 px) from every other crystal. Try 8 positions, then skip this spawn.
- A crystal scales in over 150 ms and can be damaged immediately.

### 4.4 Shattering, blasts and cascades

- A crystal shatters when its HP reaches 0. Each crystal shatters at most once.
- Volatile blasts and Shockwave damage (section 5) cannot crit and can shatter other crystals, which can trigger more blasts. Process cascades through a queue inside the same simulation step, not by recursion.

### 4.5 Shards and collection

- A shattered crystal drops its shard value as pieces: `clamp(ceil(log2(value + 1)), 1, 6)` pieces, each carrying an equal share. The piece count uses the crystal's Shards column, before multipliers, so a kind always breaks into the same number of pieces.
- The value of a drop is fixed at shatter time: crystal shards x shard value multiplier x combo multiplier.
- Pieces scatter for 0.25 s (starting at 140 to 320 px/s and slowing to a stop), then rest. A piece cannot be pulled or collected while it scatters.
- A resting piece within the **magnet radius (120 px)** of the cursor accelerates toward it (6,000 px/s², up to 1,400 px/s) and is collected within 24 px. A piece that falls outside the radius stops where it is.
- Collected value is added to the run total at once.
- At time-up, every loose piece flies to the shard counter and counts at **50%**.
- Keep fractions internally. Floor for display, and floor when the run total is added to the bank.

### 4.6 Combo

- Each shatter adds 1 to the combo. A shatter counts toward its own combo, so its drop is paid at the multiplier it reaches (the first shatter of a chain pays x1.05).
- The combo resets to 0 when no crystal has shattered for **1.5 s**.
- Combo multiplier = 1 + 0.05 x combo, capped at **x2**.

### 4.7 Timer

- A run lasts **45 s**. The timer starts when the run scene is ready, and pauses with the game.
- The last 5 seconds show a warning state. The final second of game time plays at half speed, so a 45 s run takes 46 s on the clock. The slowdown is part of `step`, so the simulation sees the same game time.
- At time-up the pulse stops, loose shards are swept up, and Results opens.

## 5. Upgrades

Cost of the next level = `round(base x growth ^ levelsOwned)`.

A node is locked until its requirement is met. All effects are per level.

### Force

| id | Name | Max | Base | Growth | Effect per level | Requires |
|---|---|---|---|---|---|---|
| power | Pulse Power | 10 | 12 | 2.0 | +1 pulse damage | none |
| quick | Quick Pulse | 8 | 25 | 2.0 | Pulse interval x0.9 | power 1 |
| flaw | Critical Flaw | 5 | 400 | 2.2 | +6% crit chance | power 3 |
| fracture | Fracture | 5 | 1,000 | 2.3 | +0.5 crit multiplier | flaw 1 |
| overcharge | Overcharge | 5 | 5,000 | 2.9 | Pulse damage x1.5 | power 6 |

Pulse damage = (1 + power) x 1.5 ^ overcharge.

### Reach

| id | Name | Max | Base | Growth | Effect per level | Requires |
|---|---|---|---|---|---|---|
| wide | Wide Pulse | 8 | 15 | 1.8 | +12% of base pulse radius | none |
| chain | Chain Lightning | 5 | 750 | 2.4 | +1 arc | wide 2 |
| shock | Shockwave | 5 | 1,500 | 2.6 | A shattered crystal deals +10% of its max HP to crystals within 110 px | wide 4 |
| seeds | Volatile Seeds | 3 | 6,000 | 3.4 | +100% Volatile spawn weight, +50% blast damage | shock 1 |
| giant | Giant Pulse | 3 | 10,000 | 3.4 | Every 5th, 4th, then 3rd pulse is giant: x1.5 radius, x2 damage | wide 6 |

Chain Lightning: after a pulse that hit at least one crystal, arcs strike the nearest crystals outside the pulse radius and within 320 px of the cursor, one arc per level. Each arc deals 50% of that pulse's damage (so twice as much after a giant pulse) and rolls crit separately. "Outside the pulse radius" means a crystal that pulse did not hit, and each arc strikes a different crystal.

Arcs and drones measure "nearest" from the cursor to the crystal's edge. A crystal is in range when its circle overlaps the range circle, the same test as the pulse.

Shockwave uses the same overlap test at 110 px, cannot crit, and adds up per level (+10% of max HP each). Volatile Seeds adds up too: weight x(1 + level), blast damage x(1 + 0.5 x level).

### Fortune

| id | Name | Max | Base | Growth | Effect per level | Requires |
|---|---|---|---|---|---|---|
| value | Shard Value | 10 | 25 | 1.8 | +20% shard value | none |
| magnet | Magnet | 5 | 60 | 2.2 | +40% of base magnet radius | none |
| gilded | Gilded Veins | 5 | 500 | 2.4 | +1.5% of spawns are Gilded | value 2 |
| momentum | Momentum | 5 | 600 | 2.4 | +0.3 s combo window, +0.5 combo cap | value 3 |
| rich | Rich Veins | 5 | 7,500 | 3.1 | Shard value x1.4 | value 6 |

Shard value multiplier = (1 + 0.2 x value) x 1.4 ^ rich.

### Time

| id | Name | Max | Base | Growth | Effect per level | Requires |
|---|---|---|---|---|---|---|
| time | Extra Time | 6 | 40 | 2.2 | +5 s run length | none |
| dense | Dense Field | 8 | 30 | 2.0 | +5 field cap, spawn rate x1.08 | none |
| drones | Drones | 4 | 2,000 | 2.7 | +1 drone | dense 2 |
| deep | Deep Veins | 3 | 1,200 | 12 | Unlocks Amethyst, then Ruby, then Prism | dense 3 |
| overtime | Overtime | 3 | 4,000 | 3.4 | Each Gilded shatter adds 1 s, up to 3 s per level per run | time 3 |

Drones orbit the cursor at 90 px. Every 0.8 s each drone hits the crystal nearest the cursor within 260 px for 50% of pulse damage, with its own crit roll. The drones take turns: with N drones, one fires every 0.8 / N s. A drone with nothing in range skips its shot.

Overtime adds its second at the moment of the shatter, so a Gilded shatter on the last step of a run keeps the run going.

### Capstone

| id | Name | Max | Cost | Effect | Requires |
|---|---|---|---|---|---|
| core | Core Breaker | 1 | 300,000 | The Core appears in every run | overcharge 1 and deep 2 |

Totals: 20 upgrades with 111 levels, plus the capstone.

### Tree screen

- A hub in the centre with four branches: Force up-left, Reach up-right, Fortune down-left, Time down-right. Lines follow the Requires column; nodes with no requirement connect to the hub.
- Node positions are data in the upgrade table, not layout code.
- A node shows an icon glyph, level pips, and one of four states: locked (dim, shows its requirement), available, affordable (glows), maxed.
- Hover or tap shows a tooltip: name, current effect, next effect, cost.
- Click buys one level. Holding the button repeats the purchase after 300 ms.
- The bank is shown at the top. "Go again" sits bottom-right.

## 6. The Core

- Once Core Breaker is owned, the Core sits at the centre of the playfield from the start of every run. Other crystals do not spawn within 150 px of it, measured from the Core's centre to the other crystal's edge. The Core does not count toward the field cap.
- Pulses, arcs and drones damage it. Volatile blasts and Shockwave do not.
- Its HP resets every run. The best attempt (percent of HP removed) is saved and shown on the Tree screen.
- A Core HP bar sits under the HUD strip. The Core shows cracks at 75%, 50% and 25%.
- Other crystals keep spawning and paying out, so a failed attempt still earns shards.
- When the Core breaks: a large explosion, 1.5 s of slow motion, then the Win screen. The run ends in the same step: the Core drops nothing and is not part of the combo, loose pieces are swept at the usual 50%, and there is no Results screen. The slow motion is view only.

## 7. Look

- **Mood:** dark space with neon crystals. No image assets: every texture is drawn in code at boot.
- **Crystals:** irregular convex polygons with 5 to 8 vertices and one inner facet line, three shape variants per kind. Each sits on a soft additive glow sprite drawn from a pre-rendered radial gradient.
- **Bloom:** one camera-level bloom pass on the playfield (not the HUD strip), WebGL only, off in Low quality. Pixels brighter than 0.6 spread by 1.5 px and are added back at 70%.
- **Type:** Rajdhani for headings and labels, JetBrains Mono for numbers. Both self-hosted through Fontsource.
- **Numbers:** compact format. 999 stays "999", 1,234 becomes "1.23k", 1,234,567 becomes "1.23M". Three significant digits, rounded down (1,999 is "1.99k", 12,345 is "12.3k").

| Use | Colour |
|---|---|
| Background | `#0b0d1a` |
| Cursor, pulse ring, accent | `#7df9ff` |
| Common | `#5ad1ff` |
| Dense | `#4f7cff` |
| Volatile | `#ff6b4a` |
| Gilded | `#ffd34d` |
| Amethyst | `#b57bff` |
| Ruby | `#ff4d7a` |
| Prism | white with a slow hue cycle |
| Shards | `#a8fff0` |
| UI text | `#e8ecff` |
| Warning | `#ff5a5a` |

HUD strip, left to right: shards this run (large), combo multiplier (centre, grows with the combo), mute and pause. A full-width timer bar drains along the bottom edge of the strip.

## 8. Feel list

Each event needs every item in its row. This list is the acceptance checklist for milestone 3.

| Event | Visual | Audio |
|---|---|---|
| Pulse fires | Ring expands from the cursor to the pulse radius and fades in 180 ms | Soft tick only when it hits nothing |
| Hit | Crystal flashes white for 60 ms and squashes to 90% then back | Short click |
| Crit | Larger floating damage number in gold | Higher click |
| Shatter | Burst of 8 to 14 particles in the crystal's colour, pieces fly out, screen shake of 5 px | Glass crack; pitch rises one semitone per 5 combo, up to 12 |
| Volatile blast | Expanding orange ring to 120 px, shake of 5 px | Low thump |
| Chain arc | Jagged line from the cursor to the target for 80 ms | Zap |
| Shard collected | Piece streaks into the cursor, counter ticks up and pops | Soft blip |
| Combo passes each 10 | Combo text pulses and changes tint | Rising chime |
| Gilded spawns | Sparkle and a brief glow | Bright ping |
| 5 s left | Timer bar turns warning red and pulses | Tick each second |
| Time-up | Loose shards sweep to the counter, field dims | Descending sweep |
| Purchase | Node pops, a line of light runs to it, bank counts down | Confirm tone |
| Cannot afford | Node shakes | Dull thud |
| Core hit | Core flashes, cracks grow at thresholds | Deep knock |
| Core breaks | Full-screen flash, 200+ particles, shake of 14 px, slow motion (30% speed, easing back over the 1.5 s) | Long shatter |

Rules for all feedback: at most one shatter sound per 40 ms; screen shake respects the setting; damage numbers show only for crits and for hits of 10% or more of a crystal's max HP. Every sound plays at most once per simulation step: one pulse makes one click, however many crystals it hits.

## 9. Audio

- Procedural sound effects with ZzFX. No audio files, no music in the base scope.
- One sound per Audio cell of the feel list (section 8), each with its own volume.
- Master volume 0.5. The mute setting persists. M mutes on every screen, and muting cuts a sound that is still playing.
- Audio starts after the first click on the Title screen.

## 10. Balance targets

| Target | Value |
|---|---|
| Shards from the first run | 30 to 45 |
| Upgrades affordable after the first run | 1 or 2 |
| Runs to win, typical player | 15 to 20 |
| Runs to win, weak and strong players | at most 24, at least 12 |
| Runs with nothing affordable | 0, except up to 2 while saving for Core Breaker |
| Late-game shatter rate | 10 to 13 per second |
| Field empty for longer than | never more than 1 s |

`tools/sim.ts` plays the real rules with a weak, a typical and a strong bot and a buyer that takes the cheapest upgrade first. `npm run sim -- --assert` fails when a target is missed, and `npm run verify` runs it. The bots are guesses at players, not measurements of people, so a real first run is the check on them.

How each target is measured: on the median of the playthroughs per bot (5 by default), except that the first-run upgrade count must be 1 or 2 in every playthrough of the typical bot. The late-game shatter rate is the typical bot's mean over its last three runs before the Core attempt.

With the numbers in this file the simulation gives: a first run of about 40 shards (32 to 47 over 12 seeds) that buys Pulse Power and Wide Pulse; a win on run 18 for the typical bot, run 21 for the weak one and run 16 or 17 for the strong one; no run with nothing to buy; 11.4 shatters per second late in the game.

What Milestone 4 changed from the starting numbers, and why:

| Number | Was | Now | Why |
|---|---|---|---|
| Common HP | 2 | 3 | First-run shards were 64. Every starting kind paid 0.4 to 0.5 shards per point of damage, so only less pay per pulse brings the first run down |
| Dense shards | 6 | 4 | With a 3 HP Common, a 6-shard Dense became the best target and the first run stayed above 45 |
| Field cap | 14 | 12 | The last tenth of first-run income; the largest field is now 52, not 54 |
| Quick Pulse base cost, Pulse Power growth | 20, 1.9 | 25, 2.0 | A third purchase after the first run now needs 51 shards, not 47 |
| Dense Field spawn rate per level | x1.2 | x1.08 | Late in the game every crystal dies as it appears, so the shatter rate is the spawn rate: it was 21.8 per second |
| Cost growth of every upgrade | see section 5 | about 80% of the old growth above 1 | The slower start and the halved late-game spawn rate moved the typical win from run 16 to run 23; cheaper levels bring it back to run 18 |
| Deep Veins growth | 18 | 12 | Ruby and Prism crystals arrive a run earlier for the weak bot |
| Core Breaker cost, Core HP | 600,000, 75,000 | 300,000, 50,000 | Late-game income is about half of what it was |

Tuning levers, in the order to reach for them: cost growth factors, Core cost and HP, spawn rate and field cap, crystal HP and shard values, effect sizes.

## 11. Save data

- One save in `localStorage` under `plinkplinkboom.save.v1`.
- Contents: version, bank, upgrade levels, stats (runs, total shards, best combo, best run, Core best percent, play seconds, won), settings (muted, quality, shake).
- Save after every purchase and at the end of every run.
- A missing, corrupt or unknown-version save starts a fresh game without an error.

## 12. Debug hook and tuning panel

Available in dev builds, and in production only with `?debug=1`.

`window.__plinkplinkboom` exposes:

| Call | Does |
|---|---|
| `getState()` | Snapshot: scene, time left, run shards, bank, levels, crystals on field, loose pieces, combo, fps, renderer, render scale, quality, bloom, muted, audio (ready, sounds started), particles, damage numbers, whether the game has switched itself to Low, the notice on screen |
| `setSeed(n)` | Seeds the run generator |
| `grant(n)` | Adds shards to the bank |
| `setLevel(id, n)` | Sets an upgrade level |
| `setTimeScale(x)` | Speeds up or slows down game time |
| `startRun()`, `endRun()` | Scene control for tests |
| `worstCase(on)` | Starts the worst-case scene of section 13 and holds it: every upgrade at its maximum, 54 crystals, 400 shard pieces, 600 particles. Nothing from it is banked or saved. `worstCase(false)` or `startRun()` leaves it |
| `setAutoQuality(on)` | Turns the automatic switch to Low quality off or on. Opening the page with `?debug=1&autoquality=off` starts with it off, which is how the smoke tests hold High on a software renderer |

The tuning panel (Tweakpane, dev builds only) has live sliders for the run rules and the feel values, and a "Copy as JSON" button so playtest feedback can be pasted back as numbers. It sits bottom left, folded to its title bar until clicked; the backquote key hides and shows it.

## 13. Performance budget

- 60 fps with the worst-case field: 54 crystals, 400 shard pieces, 600 particles. (The largest field the upgrades give is 52 crystals and the Core.)
- Hard caps: 400 shard pieces (overflow is banked at once), 600 particles, 40 damage numbers.
- Pool every repeated object. No allocations inside per-frame loops.
- The 60 fps budget is for a 1280x720 canvas. High quality in a larger window draws up to four times as many pixels (section 3); Low quality and the automatic switch below are what protect a slow machine.
- Low quality halves particle counts, turns bloom off and draws at 1280x720. If the average frame rate stays under 45 for 3 seconds, switch to Low once and say so on screen.
- How the switch is measured: during a run, on High quality, the frame rate is averaged over each second; three seconds in a row under 45 switch the game to Low. One second at 45 or more starts the count again, and a frame longer than a second (a tab coming back) is ignored. The switch happens at most once per visit, the setting is saved, and a notice under the HUD strip says so for 8 seconds. A player who turns High back on in the pause overlay keeps it for that visit.
- `npm run perf` times the worst-case scene (section 12) in four window and Quality settings. `PERF_GPU=1 npm run perf` does it on the machine's graphics card, not the software renderer.

## 14. Stretch, only after the final gate

New Game+ with a harder Core, a daily seed, speedrun splits on the Win screen.
