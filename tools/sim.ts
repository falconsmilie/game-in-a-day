/**
 * Headless balance simulation over the real rules: the same `step`, the same upgrade table
 * and the same banking as the game. A bot moves the pointer, a greedy buyer spends the
 * bank, and the whole game is played from a fresh save to the Core break.
 *
 *   npm run sim                 tables for the weak, typical and strong bots
 *   npm run sim -- --assert     also exit 1 when a target in SPEC section 10 is missed
 *   npm run sim -- --seeds 8    playthroughs per bot (default 5)
 *   npm run sim -- --quiet      summary only
 *   npm run sim -- --set spawn.rate=2.5 --set crystal.dense.shards=5
 *                               try numbers without editing the tables
 */
import { balance } from '../src/rules/balance';
import { CRYSTAL_KINDS, kindIndex } from '../src/rules/crystals';
import { bankRun, type GameState, newGame } from '../src/rules/game';
import { createRng, nextFloat, type Rng } from '../src/rules/rng';
import {
  comboMultiplier,
  coreProgress,
  createRun,
  fieldCount,
  MAX_CRYSTALS,
  MAX_PIECES,
  type RunInput,
  type RunState,
  step,
} from '../src/rules/run';
import { deriveStats, type RunStats } from '../src/rules/stats';
import {
  affordableCount,
  canBuy,
  cost,
  isMaxed,
  isUnlocked,
  purchase,
  UPGRADE_IDS,
  UPGRADES,
  type UpgradeId,
} from '../src/rules/upgrades';

declare const process: { argv: string[]; exitCode?: number };

const DT = 1 / 60;
/** A playthrough that has not won by this run is reported as not finishing. */
const MAX_RUNS = 40;
const CORE = kindIndex('core');
/** How far ahead, in seconds, the bot weighs a spot: time spent travelling earns nothing. */
const HORIZON = 2.5;
/** Spots tried around the Core when the bot is going for it. */
const CORE_RING_SPOTS = 24;

interface Bot {
  name: string;
  /** Fastest the pointer moves, in px/s. */
  speed: number;
  /** Seconds between decisions: reaction time. */
  retarget: number;
  /** Crystals further away than this are not considered. */
  sight: number;
  /** The pointer lands this far from where the bot meant, at most. */
  aimError: number;
  /** How much the bot cares about loose pieces, from 0 to 1. */
  pieceCare: number;
  /** The bot goes for the Core once its estimate of the damage is this share of Core HP. */
  coreConfidence: number;
}

const BOTS: Bot[] = [
  {
    name: 'weak',
    speed: 420,
    retarget: 0.7,
    sight: 320,
    aimError: 45,
    pieceCare: 0.4,
    coreConfidence: 1.1,
  },
  {
    name: 'typical',
    speed: 800,
    retarget: 0.35,
    sight: 520,
    aimError: 18,
    pieceCare: 0.8,
    coreConfidence: 0.95,
  },
  {
    name: 'strong',
    speed: 1400,
    retarget: 0.12,
    sight: 2000,
    aimError: 0,
    pieceCare: 1,
    coreConfidence: 0.9,
  },
];

/** Damage per second the player would deal to the Core by parking on it. */
function coreDps(stats: RunStats): number {
  const crit = 1 + stats.critChance * (stats.critMult - 1);
  const giant = stats.giantEvery > 0 ? 1 + (balance.giant.damageMult - 1) / stats.giantEvery : 1;
  const pulse = (stats.pulseDamage * crit * giant) / stats.pulseInterval;
  const drones =
    (stats.drones * stats.pulseDamage * balance.drones.damageMult * crit) / balance.drones.interval;
  return pulse + drones;
}

/**
 * What a spot is worth over the next few seconds, in shards: what the pulse would earn
 * there, plus what the magnet would pick up. Travelling there earns nothing.
 */
function spotScore(state: RunState, bot: Bot, x: number, y: number, input: RunInput): number {
  const stats = state.stats;
  const worth = stats.shardValueMult * comboMultiplier(state);
  let perPulse = 0;
  for (let i = 0; i < MAX_CRYSTALS; i++) {
    const c = state.crystals[i];
    if (!c.active || c.kind === CORE) continue;
    const reach = stats.pulseRadius + c.radius;
    const dx = c.x - x;
    const dy = c.y - y;
    if (dx * dx + dy * dy > reach * reach) continue;
    const pulses = Math.max(1, Math.ceil(c.hp / stats.pulseDamage));
    perPulse += (CRYSTAL_KINDS[c.kind].shards * worth) / pulses;
  }

  let loose = 0;
  if (bot.pieceCare > 0 && state.pieceCount > 0) {
    const magnetSq = stats.magnetRadius * stats.magnetRadius;
    for (let i = 0; i < MAX_PIECES; i++) {
      const p = state.pieces[i];
      if (!p.active) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      if (dx * dx + dy * dy <= magnetSq) loose += p.value;
    }
  }

  const travel = Math.hypot(x - input.x, y - input.y) / bot.speed;
  const stay = Math.max(0, HORIZON - travel);
  // A piece left on the floor still pays half at time-up, so picking it up gains half.
  const gain = loose * (1 - balance.run.sweepShare) * bot.pieceCare;
  return (perPulse * stay) / stats.pulseInterval + (travel < HORIZON ? gain : 0);
}

interface Target {
  x: number;
  y: number;
}

/** Picks the best spot the bot can see: on a crystal, on a loose piece, or by the Core. */
function chooseTarget(
  state: RunState,
  bot: Bot,
  input: RunInput,
  focusCore: boolean,
  out: Target,
): void {
  let best = 0;
  let bestX = input.x;
  let bestY = input.y;
  const consider = (x: number, y: number, bonus: number) => {
    const score = spotScore(state, bot, x, y, input) + bonus;
    if (score > best) {
      best = score;
      bestX = x;
      bestY = y;
    }
  };

  const core = state.coreSlot >= 0 && !state.coreBroken ? state.crystals[state.coreSlot] : null;
  if (focusCore && core) {
    // Stand where the pulse still touches the Core, on the side with the most to earn.
    const field = balance.field;
    const ring = core.radius + state.stats.pulseRadius - 12;
    best = -1;
    for (let i = 0; i < CORE_RING_SPOTS; i++) {
      const angle = (i / CORE_RING_SPOTS) * Math.PI * 2;
      const x = core.x + Math.cos(angle) * ring;
      const y = core.y + Math.sin(angle) * ring;
      if (x < 0 || x > field.width || y < field.hudHeight || y > field.height) continue;
      consider(x, y, 0);
    }
    out.x = bestX;
    out.y = bestY;
    return;
  }

  const sightSq = bot.sight * bot.sight;
  let nearest = Number.POSITIVE_INFINITY;
  let nearestX = input.x;
  let nearestY = input.y;
  for (let i = 0; i < MAX_CRYSTALS; i++) {
    const c = state.crystals[i];
    if (!c.active || c.kind === CORE) continue;
    const dx = c.x - input.x;
    const dy = c.y - input.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < nearest) {
      nearest = distSq;
      nearestX = c.x;
      nearestY = c.y;
    }
    if (distSq <= sightSq) consider(c.x, c.y, 0);
  }
  if (bot.pieceCare > 0) {
    // Every eighth piece is enough: neighbours stand for each other through the magnet.
    for (let i = 0; i < MAX_PIECES; i += 8) {
      const p = state.pieces[i];
      if (!p.active) continue;
      const dx = p.x - input.x;
      const dy = p.y - input.y;
      if (dx * dx + dy * dy <= sightSq) consider(p.x, p.y, 0);
    }
  }
  if (best <= 0) {
    // Nothing worth having in sight: walk to the nearest crystal.
    bestX = nearestX;
    bestY = nearestY;
  }
  out.x = bestX;
  out.y = bestY;
}

interface RunReport {
  run: number;
  seconds: number;
  shards: number;
  shatterRate: number;
  bestCombo: number;
  bankBefore: number;
  bought: UpgradeId[];
  /** Upgrades that could be bought with the bank the run ended on, before buying. */
  affordable: number;
  /** Nothing was affordable, and the only thing in reach was Core Breaker. */
  savingForCore: boolean;
  corePercent: number;
  focusCore: boolean;
  longestEmpty: number;
  firstShatter: number;
  won: boolean;
}

function playRun(
  game: GameState,
  bot: Bot,
  seed: number,
  botRng: Rng,
): RunState & {
  focusCore: boolean;
  longestEmpty: number;
} {
  const stats = deriveStats(game.levels);
  const state = createRun(seed, stats);
  const input: RunInput = { x: state.cursorX, y: state.cursorY };
  const target: Target = { x: input.x, y: input.y };
  const coreHp = CORE >= 0 ? CRYSTAL_KINDS[CORE].hp : 0;
  const focusCore =
    stats.hasCore && coreDps(stats) * stats.runSeconds >= coreHp * bot.coreConfidence;

  let think = 0;
  let empty = 0;
  let longestEmpty = 0;
  while (!state.ended) {
    think -= DT;
    if (think <= 0) {
      think = bot.retarget;
      chooseTarget(state, bot, input, focusCore, target);
      if (bot.aimError > 0) {
        const angle = nextFloat(botRng) * Math.PI * 2;
        const miss = nextFloat(botRng) * bot.aimError;
        target.x += Math.cos(angle) * miss;
        target.y += Math.sin(angle) * miss;
      }
    }
    const dx = target.x - input.x;
    const dy = target.y - input.y;
    const dist = Math.hypot(dx, dy);
    const reach = bot.speed * DT;
    if (dist <= reach) {
      input.x = target.x;
      input.y = target.y;
    } else {
      input.x += (dx / dist) * reach;
      input.y += (dy / dist) * reach;
    }

    step(state, DT, input);
    empty = fieldCount(state) === 0 ? empty + DT : 0;
    if (empty > longestEmpty) longestEmpty = empty;
  }
  return Object.assign(state, { focusCore, longestEmpty });
}

/**
 * The greedy buyer: Core Breaker as soon as it can be afforded, otherwise the cheapest
 * upgrade that can be bought, again and again until nothing is affordable.
 */
function spend(game: GameState): UpgradeId[] {
  const bought: UpgradeId[] = [];
  for (;;) {
    let pick: UpgradeId | null = null;
    if (canBuy(game.levels, game.bank, 'core')) {
      pick = 'core';
    } else {
      let cheapest = Number.POSITIVE_INFINITY;
      for (const id of UPGRADE_IDS) {
        if (!canBuy(game.levels, game.bank, id)) continue;
        const price = cost(id, game.levels[id]);
        if (price < cheapest) {
          cheapest = price;
          pick = id;
        }
      }
    }
    if (!pick || !purchase(game, pick)) return bought;
    bought.push(pick);
  }
}

/** True when Core Breaker is unlocked, not owned, and nothing else can be afforded. */
function isSavingForCore(game: GameState): boolean {
  if (isMaxed(game.levels, 'core') || !isUnlocked(game.levels, 'core')) return false;
  return affordableCount(game.levels, game.bank) === 0;
}

interface Playthrough {
  bot: string;
  seed: number;
  runs: RunReport[];
  /** Run number of the Core break, or 0 when the playthrough never won. */
  wonOnRun: number;
}

function playthrough(bot: Bot, seed: number): Playthrough {
  const game = newGame();
  // The bot's own generator, so its misses never disturb the run's randomness.
  const botRng = createRng(seed * 7919 + 17);
  const runs: RunReport[] = [];
  let wonOnRun = 0;
  for (let run = 1; run <= MAX_RUNS && wonOnRun === 0; run++) {
    const state = playRun(game, bot, seed * 1000 + run, botRng);
    const summary = bankRun(game, state);
    const bankBefore = game.bank;
    const affordable = affordableCount(game.levels, game.bank);
    const savingForCore = isSavingForCore(game);
    const bought = summary.coreBroken ? [] : spend(game);
    if (summary.coreBroken) wonOnRun = run;
    runs.push({
      run,
      seconds: state.elapsed,
      shards: summary.shards,
      shatterRate: state.shattered / state.elapsed,
      bestCombo: state.bestCombo,
      bankBefore,
      bought,
      affordable,
      savingForCore,
      corePercent: state.coreSlot >= 0 ? coreProgress(state) * 100 : -1,
      focusCore: state.focusCore,
      longestEmpty: state.longestEmpty,
      firstShatter: state.firstShatterAt,
      won: summary.coreBroken,
    });
  }
  return { bot: bot.name, seed, runs, wonOnRun };
}

function compact(value: number): string {
  if (value < 1000) return String(Math.floor(value));
  if (value < 1e6) return `${(value / 1e3).toFixed(value < 1e4 ? 2 : 1)}k`;
  return `${(value / 1e6).toFixed(2)}M`;
}

/** "power x3, wide, quick x2": purchases in the order they were first made. */
function purchases(bought: UpgradeId[]): string {
  const counts = new Map<UpgradeId, number>();
  for (const id of bought) counts.set(id, (counts.get(id) ?? 0) + 1);
  const parts: string[] = [];
  for (const [id, n] of counts) parts.push(n > 1 ? `${id} x${n}` : id);
  return parts.length > 0 ? parts.join(', ') : '-';
}

function printTable(play: Playthrough): void {
  console.log(`\n${play.bot} bot, seed ${play.seed}`);
  console.log(' run  secs   shards  shat/s  combo     bank  core  bought');
  for (const r of play.runs) {
    const core = r.corePercent < 0 ? '   -' : `${Math.floor(r.corePercent)}%`.padStart(4);
    const note = r.won
      ? 'CORE BROKEN'
      : `${purchases(r.bought)}${r.affordable === 0 ? (r.savingForCore ? '  (saving for Core Breaker)' : '  (nothing affordable)') : ''}`;
    console.log(
      [
        String(r.run).padStart(4),
        r.seconds.toFixed(0).padStart(5),
        compact(r.shards).padStart(8),
        r.shatterRate.toFixed(1).padStart(7),
        String(r.bestCombo).padStart(6),
        compact(r.bankBefore).padStart(8),
        `${core}${r.focusCore ? '*' : ' '}`,
        ` ${note}`,
      ].join(' '),
    );
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}

interface Check {
  target: string;
  measured: string;
  pass: boolean;
}

function argNumber(name: string, fallback: number): number {
  const index = process.argv.indexOf(name);
  const value = index >= 0 ? Number(process.argv[index + 1]) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

/**
 * `--set path=value` changes one number for this simulation only, so a value can be tried
 * without editing a table. Paths: `spawn.rate` (anything in `balance`),
 * `crystal.dense.shards`, `upgrade.power.growth`.
 */
function applyOverride(text: string): string {
  const eq = text.indexOf('=');
  const path = eq > 0 ? text.slice(0, eq).split('.') : [];
  const value = Number(text.slice(eq + 1));
  if (path.length < 2 || !Number.isFinite(value)) throw new Error(`--set: cannot read "${text}"`);

  let node: unknown = balance;
  if (path[0] === 'crystal') node = CRYSTAL_KINDS.find((kind) => kind.id === path[1]);
  if (path[0] === 'upgrade') node = UPGRADES.find((def) => def.id === path[1]);
  const keys = path[0] === 'crystal' || path[0] === 'upgrade' ? path.slice(2) : path;
  for (const key of keys.slice(0, -1)) {
    node = typeof node === 'object' && node !== null ? Reflect.get(node, key) : undefined;
  }
  const last = keys[keys.length - 1];
  if (typeof node !== 'object' || node === null || typeof Reflect.get(node, last) !== 'number') {
    throw new Error(`--set: no number at "${path.join('.')}"`);
  }
  const before = Reflect.get(node, last);
  Reflect.set(node, last, value);
  return `${path.join('.')}: ${before} -> ${value}`;
}

const seeds = argNumber('--seeds', 5);
const quiet = process.argv.includes('--quiet');
const assert = process.argv.includes('--assert');
const overrides: string[] = [];
for (let i = 0; i < process.argv.length - 1; i++) {
  if (process.argv[i] === '--set') overrides.push(applyOverride(process.argv[i + 1]));
}

const byBot = new Map<string, Playthrough[]>();
for (const bot of BOTS) {
  const plays: Playthrough[] = [];
  for (let seed = 1; seed <= seeds; seed++) plays.push(playthrough(bot, seed));
  byBot.set(bot.name, plays);
  if (!quiet) printTable(plays[0]);
}

const playsOf = (name: string): Playthrough[] => byBot.get(name) ?? [];
/** Runs to win per playthrough; a playthrough that never won counts as past the limit. */
const runsToWin = (name: string): number[] =>
  playsOf(name).map((p) => (p.wonOnRun > 0 ? p.wonOnRun : MAX_RUNS + 1));
const range = (values: number[]): string =>
  `median ${median(values)}, range ${Math.min(...values)} to ${Math.max(...values)}`;
const shown = (runs: number[]): string => range(runs).replaceAll(String(MAX_RUNS + 1), 'no win');

const typical = playsOf('typical');
const everyPlay = [...byBot.values()].flat();
const everyRun = everyPlay.flatMap((p) => p.runs);

const firstRunShards = typical.map((p) => p.runs[0].shards);
const firstRunBuys = typical.map((p) => p.runs[0].bought.length);
const typicalRuns = runsToWin('typical');
const weakRuns = runsToWin('weak');
const strongRuns = runsToWin('strong');

/** Per playthrough: runs with nothing affordable, split by whether Core Breaker explains it. */
const stuck = everyPlay.map((p) => ({
  saving: p.runs.filter((r) => !r.won && r.affordable === 0 && r.savingForCore).length,
  other: p.runs.filter((r) => !r.won && r.affordable === 0 && !r.savingForCore).length,
}));
const worstSaving = Math.max(...stuck.map((s) => s.saving));
const worstOther = Math.max(...stuck.map((s) => s.other));

/** Late game: the last three runs of each typical playthrough that were not Core attempts. */
const lateRates = typical.flatMap((p) =>
  p.runs
    .filter((r) => !r.focusCore)
    .slice(-3)
    .map((r) => r.shatterRate),
);
const lateRate = mean(lateRates);
const longestEmpty = Math.max(...everyRun.map((r) => r.longestEmpty));

const checks: Check[] = [
  {
    target: 'Shards from the first run: 30 to 45',
    measured: `mean ${mean(firstRunShards).toFixed(1)}, range ${Math.min(...firstRunShards)} to ${Math.max(...firstRunShards)} (typical bot)`,
    pass: mean(firstRunShards) >= 30 && mean(firstRunShards) <= 45,
  },
  {
    target: 'Upgrades affordable after the first run: 1 or 2',
    measured: `${range(firstRunBuys)} bought (typical bot)`,
    pass: firstRunBuys.every((n) => n >= 1 && n <= 2),
  },
  {
    target: 'Runs to win, typical player: 15 to 20',
    measured: shown(typicalRuns),
    pass: median(typicalRuns) >= 15 && median(typicalRuns) <= 20,
  },
  {
    target: 'Runs to win, weak player: at most 24',
    measured: shown(weakRuns),
    pass: median(weakRuns) <= 24,
  },
  {
    target: 'Runs to win, strong player: at least 12',
    measured: shown(strongRuns),
    pass: median(strongRuns) >= 12,
  },
  {
    target: 'Runs with nothing affordable: 0, except up to 2 while saving for Core Breaker',
    measured: `worst playthrough: ${worstOther} with nothing affordable, ${worstSaving} saving for Core Breaker`,
    pass: worstOther === 0 && worstSaving <= 2,
  },
  {
    target: 'Late-game shatter rate: 10 to 13 per second',
    measured: `mean ${lateRate.toFixed(1)} per second (typical bot, last three runs before the Core attempt)`,
    pass: lateRate >= 10 && lateRate <= 13,
  },
  {
    target: 'Field empty for longer than: never more than 1 s',
    measured: `longest ${longestEmpty.toFixed(2)} s over ${everyRun.length} runs`,
    pass: longestEmpty <= 1,
  },
];

console.log(`\nSummary: ${seeds} playthroughs per bot, real rules, greedy buyer`);
for (const line of overrides) console.log(`  --set ${line}`);
for (const bot of BOTS) {
  const runs = runsToWin(bot.name);
  console.log(`  ${bot.name.padEnd(8)} runs to win: ${shown(runs)}`);
}
console.log(
  `  first shatter (typical, run 1): mean ${mean(typical.map((p) => p.runs[0].firstShatter)).toFixed(2)} s`,
);

console.log('\nSPEC section 10 targets');
let missed = 0;
for (const check of checks) {
  if (!check.pass) missed++;
  console.log(`  ${check.pass ? 'ok  ' : 'MISS'}  ${check.target}`);
  console.log(`        ${check.measured}`);
}

const unfinished = everyPlay.filter((p) => p.wonOnRun === 0).length;
if (unfinished > 0) {
  console.log(
    `\n${unfinished} of ${everyPlay.length} playthroughs did not win in ${MAX_RUNS} runs.`,
  );
}

if (assert) {
  if (missed > 0 || unfinished > 0) {
    console.log(`\n--assert: ${missed} target(s) missed.`);
    process.exitCode = 1;
  } else {
    console.log('\n--assert: every target met.');
  }
} else if (missed > 0) {
  console.log(`\n${missed} target(s) missed. Run with --assert to fail on a miss.`);
}
