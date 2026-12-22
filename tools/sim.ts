/**
 * Headless run over the real rules. Milestone 1: one zero-upgrade run per seed with a
 * simple pointer bot, to measure the toy. The full balance simulation (upgrade buyer,
 * weak and strong bots, --assert against SPEC section 10) arrives in milestone 2.
 */
import {
  createRun,
  MAX_CRYSTALS,
  MAX_PIECES,
  type RunInput,
  type RunState,
  step,
} from '../src/rules/run';

declare const process: { argv: string[] };

const DT = 1 / 60;
const SEEDS = 20;
/** Fastest the bot moves the pointer, in px/s. A relaxed human sweep. */
const BOT_SPEED = 900;
/** The bot detours for loose pieces this close before it moves on. */
const PIECE_DETOUR = 160;

/** Steers toward a loose piece nearby, else toward the nearest crystal. */
function steer(state: RunState, input: RunInput): void {
  let tx = input.x;
  let ty = input.y;
  let best = Number.POSITIVE_INFINITY;

  for (let i = 0; i < MAX_PIECES; i++) {
    const p = state.pieces[i];
    if (!p.active) continue;
    const d = Math.hypot(p.x - input.x, p.y - input.y);
    if (d < PIECE_DETOUR && d < best) {
      best = d;
      tx = p.x;
      ty = p.y;
    }
  }
  if (best === Number.POSITIVE_INFINITY) {
    for (let i = 0; i < MAX_CRYSTALS; i++) {
      const c = state.crystals[i];
      if (!c.active) continue;
      const d = Math.hypot(c.x - input.x, c.y - input.y);
      if (d < best) {
        best = d;
        tx = c.x;
        ty = c.y;
      }
    }
  }
  if (best === Number.POSITIVE_INFINITY) return;

  const dist = Math.hypot(tx - input.x, ty - input.y);
  const reach = BOT_SPEED * DT;
  if (dist <= reach) {
    input.x = tx;
    input.y = ty;
  } else {
    input.x += ((tx - input.x) / dist) * reach;
    input.y += ((ty - input.y) / dist) * reach;
  }
}

interface Result {
  seed: number;
  shards: number;
  shattered: number;
  bestCombo: number;
  firstShatterAt: number;
  swept: number;
  longestEmpty: number;
}

function simulate(seed: number): Result {
  const state = createRun(seed);
  const input: RunInput = { x: state.cursorX, y: state.cursorY };
  let empty = 0;
  let longestEmpty = 0;
  while (!state.ended) {
    steer(state, input);
    step(state, DT, input);
    empty = state.crystalCount === 0 ? empty + DT : 0;
    longestEmpty = Math.max(longestEmpty, empty);
  }
  return {
    seed,
    shards: Math.floor(state.shards),
    shattered: state.shattered,
    bestCombo: state.bestCombo,
    firstShatterAt: state.firstShatterAt,
    swept: state.sweptShards,
    longestEmpty,
  };
}

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

const results: Result[] = [];
for (let seed = 1; seed <= SEEDS; seed++) results.push(simulate(seed));

console.log('Zero-upgrade run, simple bot, real rules');
console.log('seed  shards  shattered  best combo  first shatter  swept  longest empty');
for (const r of results) {
  console.log(
    [
      String(r.seed).padStart(4),
      String(r.shards).padStart(7),
      String(r.shattered).padStart(10),
      String(r.bestCombo).padStart(11),
      `${r.firstShatterAt.toFixed(2)} s`.padStart(14),
      r.swept.toFixed(1).padStart(6),
      `${r.longestEmpty.toFixed(2)} s`.padStart(14),
    ].join(' '),
  );
}

const shards = results.map((r) => r.shards);
console.log(
  `\nshards: mean ${mean(shards).toFixed(1)}, min ${Math.min(...shards)}, max ${Math.max(...shards)}` +
    ` (SPEC section 10 target for the first run: 30 to 45)`,
);
console.log(
  `first shatter: mean ${mean(results.map((r) => r.firstShatterAt)).toFixed(2)} s, ` +
    `worst ${Math.max(...results.map((r) => r.firstShatterAt)).toFixed(2)} s`,
);
console.log(`shattered: mean ${mean(results.map((r) => r.shattered)).toFixed(1)}`);

if (process.argv.includes('--assert')) {
  console.log('\n--assert: targets are not enforced until the full simulation in milestone 2.');
}
