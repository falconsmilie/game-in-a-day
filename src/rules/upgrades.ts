import { balance } from './balance';
import { CRYSTAL_KINDS } from './crystals';

export const UPGRADE_IDS = [
  'power',
  'quick',
  'flaw',
  'fracture',
  'overcharge',
  'wide',
  'chain',
  'shock',
  'seeds',
  'giant',
  'value',
  'magnet',
  'gilded',
  'momentum',
  'rich',
  'time',
  'dense',
  'drones',
  'deep',
  'overtime',
  'core',
] as const;

export type UpgradeId = (typeof UPGRADE_IDS)[number];

/** Levels owned, for every upgrade. */
export type Levels = Record<UpgradeId, number>;

export type Branch = 'force' | 'reach' | 'fortune' | 'time' | 'capstone';

export interface Requirement {
  id: UpgradeId;
  level: number;
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  branch: Branch;
  maxLevel: number;
  /** Cost of the first level. */
  baseCost: number;
  /** Each level costs this many times the one before. */
  growth: number;
  /** Every one of these must be owned before the first level can be bought. */
  requires: readonly Requirement[];
  /** Centre of the node on the Tree screen, in canvas pixels. */
  x: number;
  y: number;
  /** Short mark drawn inside the node. */
  glyph: string;
  /** What owning `level` levels does, for the tooltip. `level` is at least 1. */
  effect(level: number): string;
}

/** Where the Tree screen draws its hub. Nodes with no requirement connect to it. */
export const TREE_HUB = { x: 640, y: 385 };

/** At most two decimals, with no trailing zeros: 1.5, 0.66, 12. */
function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function percent(value: number): string {
  return `${num(value * 100)}%`;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const ones = n % 10;
  return `${n}${ones === 1 ? 'st' : ones === 2 ? 'nd' : ones === 3 ? 'rd' : 'th'}`;
}

/** Names of the kinds Deep Veins has unlocked at `level`: "Amethyst and Ruby". */
function deepKinds(level: number): string {
  const names: string[] = [];
  for (const kind of CRYSTAL_KINDS) {
    if (kind.deepLevel > 0 && kind.deepLevel <= level) names.push(kind.name);
  }
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const u = balance.upgrades;

/**
 * The upgrade table (SPEC section 5). Costs, limits, requirements and Tree positions are
 * data here; what a level does to a run is worked out in `stats.ts`.
 */
export const UPGRADES: readonly UpgradeDef[] = [
  // Force, up-left.
  {
    id: 'power',
    name: 'Pulse Power',
    branch: 'force',
    maxLevel: 10,
    baseCost: 12,
    growth: 1.9,
    requires: [],
    x: 500,
    y: 300,
    glyph: 'PP',
    effect: (level) => `+${num(u.powerDamage * level)} pulse damage`,
  },
  {
    id: 'quick',
    name: 'Quick Pulse',
    branch: 'force',
    maxLevel: 8,
    baseCost: 20,
    growth: 2.2,
    requires: [{ id: 'power', level: 1 }],
    x: 330,
    y: 300,
    glyph: 'QP',
    effect: (level) => `Pulse interval x${num(u.quickIntervalMult ** level)}`,
  },
  {
    id: 'flaw',
    name: 'Critical Flaw',
    branch: 'force',
    maxLevel: 5,
    baseCost: 400,
    growth: 2.5,
    requires: [{ id: 'power', level: 3 }],
    x: 415,
    y: 180,
    glyph: 'CF',
    effect: (level) => `${percent(u.flawCritChance * level)} crit chance`,
  },
  {
    id: 'fracture',
    name: 'Fracture',
    branch: 'force',
    maxLevel: 5,
    baseCost: 1000,
    growth: 2.6,
    requires: [{ id: 'flaw', level: 1 }],
    x: 245,
    y: 180,
    glyph: 'FR',
    effect: (level) => `Crits deal x${num(balance.pulse.critMult + u.fractureCritMult * level)}`,
  },
  {
    id: 'overcharge',
    name: 'Overcharge',
    branch: 'force',
    maxLevel: 5,
    baseCost: 5000,
    growth: 3.4,
    requires: [{ id: 'power', level: 6 }],
    x: 560,
    y: 150,
    glyph: 'OC',
    effect: (level) => `Pulse damage x${num(u.overchargeDamageMult ** level)}`,
  },

  // Reach, up-right.
  {
    id: 'wide',
    name: 'Wide Pulse',
    branch: 'reach',
    maxLevel: 8,
    baseCost: 15,
    growth: 2.0,
    requires: [],
    x: 780,
    y: 300,
    glyph: 'WP',
    effect: (level) => `Pulse radius +${percent(u.wideRadius * level)}`,
  },
  {
    id: 'chain',
    name: 'Chain Lightning',
    branch: 'reach',
    maxLevel: 5,
    baseCost: 750,
    growth: 2.8,
    requires: [{ id: 'wide', level: 2 }],
    x: 950,
    y: 300,
    glyph: 'CL',
    effect: (level) =>
      `${plural(level, 'arc')} per pulse, each ${percent(balance.chain.damageMult)} damage`,
  },
  {
    id: 'shock',
    name: 'Shockwave',
    branch: 'reach',
    maxLevel: 5,
    baseCost: 1500,
    growth: 3.0,
    requires: [{ id: 'wide', level: 4 }],
    x: 865,
    y: 180,
    glyph: 'SW',
    effect: (level) =>
      `A shatter hits its neighbours for ${percent(u.shockDamage * level)} of its HP`,
  },
  {
    id: 'seeds',
    name: 'Volatile Seeds',
    branch: 'reach',
    maxLevel: 3,
    baseCost: 6000,
    growth: 4.0,
    requires: [{ id: 'shock', level: 1 }],
    x: 1035,
    y: 180,
    glyph: 'VS',
    effect: (level) =>
      `Volatiles: +${percent(u.seedsWeight * level)} spawn weight, +${percent(u.seedsBlast * level)} blast damage`,
  },
  {
    id: 'giant',
    name: 'Giant Pulse',
    branch: 'reach',
    maxLevel: 3,
    baseCost: 10000,
    growth: 4.0,
    requires: [{ id: 'wide', level: 6 }],
    x: 720,
    y: 150,
    glyph: 'GP',
    effect: (level) =>
      `Every ${ordinal(balance.giant.every[level - 1])} pulse is giant: x${num(balance.giant.radiusMult)} radius, x${num(balance.giant.damageMult)} damage`,
  },

  // Fortune, down-left.
  {
    id: 'value',
    name: 'Shard Value',
    branch: 'fortune',
    maxLevel: 10,
    baseCost: 25,
    growth: 2.0,
    requires: [],
    x: 510,
    y: 480,
    glyph: 'SV',
    effect: (level) => `Shard value +${percent(u.valueBonus * level)}`,
  },
  {
    id: 'magnet',
    name: 'Magnet',
    branch: 'fortune',
    maxLevel: 5,
    baseCost: 60,
    growth: 2.5,
    requires: [],
    x: 350,
    y: 440,
    glyph: 'MG',
    effect: (level) => `Magnet radius +${percent(u.magnetRadius * level)}`,
  },
  {
    id: 'gilded',
    name: 'Gilded Veins',
    branch: 'fortune',
    maxLevel: 5,
    baseCost: 500,
    growth: 2.8,
    requires: [{ id: 'value', level: 2 }],
    x: 330,
    y: 560,
    glyph: 'GV',
    effect: (level) => `${percent(u.gildedChance * level)} of spawns are Gilded`,
  },
  {
    id: 'momentum',
    name: 'Momentum',
    branch: 'fortune',
    maxLevel: 5,
    baseCost: 600,
    growth: 2.8,
    requires: [{ id: 'value', level: 3 }],
    x: 450,
    y: 610,
    glyph: 'MO',
    effect: (level) =>
      `Combo window +${num(u.momentumWindow * level)} s, combo cap x${num(balance.combo.maxMult + u.momentumCap * level)}`,
  },
  {
    id: 'rich',
    name: 'Rich Veins',
    branch: 'fortune',
    maxLevel: 5,
    baseCost: 7500,
    growth: 3.7,
    requires: [{ id: 'value', level: 6 }],
    x: 570,
    y: 610,
    glyph: 'RV',
    effect: (level) => `Shard value x${num(u.richMult ** level)}`,
  },

  // Time, down-right.
  {
    id: 'time',
    name: 'Extra Time',
    branch: 'time',
    maxLevel: 6,
    baseCost: 40,
    growth: 2.5,
    requires: [],
    x: 930,
    y: 430,
    glyph: 'ET',
    effect: (level) => `+${num(u.timeSeconds * level)} s run length`,
  },
  {
    id: 'dense',
    name: 'Dense Field',
    branch: 'time',
    maxLevel: 8,
    baseCost: 30,
    growth: 2.2,
    requires: [],
    x: 770,
    y: 480,
    glyph: 'DF',
    effect: (level) =>
      `+${num(u.denseCap * level)} field cap, spawn rate x${num(u.denseRateMult ** level)}`,
  },
  {
    id: 'drones',
    name: 'Drones',
    branch: 'time',
    maxLevel: 4,
    baseCost: 2000,
    growth: 3.2,
    requires: [{ id: 'dense', level: 2 }],
    x: 850,
    y: 600,
    glyph: 'DR',
    effect: (level) =>
      `${plural(level, 'drone')}, each ${percent(balance.drones.damageMult)} damage every ${num(balance.drones.interval)} s`,
  },
  {
    id: 'deep',
    name: 'Deep Veins',
    branch: 'time',
    maxLevel: 3,
    baseCost: 1200,
    growth: 18,
    requires: [{ id: 'dense', level: 3 }],
    x: 710,
    y: 610,
    glyph: 'DV',
    effect: (level) => `${deepKinds(level)} crystals spawn`,
  },
  {
    id: 'overtime',
    name: 'Overtime',
    branch: 'time',
    maxLevel: 3,
    baseCost: 4000,
    growth: 4.0,
    requires: [{ id: 'time', level: 3 }],
    x: 1090,
    y: 500,
    glyph: 'OT',
    effect: (level) =>
      `A Gilded shatter adds ${num(u.overtimeSeconds)} s, up to ${num(u.overtimeMaxSeconds * level)} s per run`,
  },

  // Capstone. It sits on the hub: its two requirements are in opposite branches.
  {
    id: 'core',
    name: 'Core Breaker',
    branch: 'capstone',
    maxLevel: 1,
    baseCost: 600000,
    growth: 1,
    requires: [
      { id: 'overcharge', level: 1 },
      { id: 'deep', level: 2 },
    ],
    x: TREE_HUB.x,
    y: TREE_HUB.y,
    glyph: 'CB',
    effect: () => 'The Core appears in every run. Break it to win',
  },
];

const BY_ID = new Map<UpgradeId, UpgradeDef>(UPGRADES.map((def) => [def.id, def]));

export function upgradeDef(id: UpgradeId): UpgradeDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`unknown upgrade: ${id}`);
  return def;
}

export function isUpgradeId(id: string): id is UpgradeId {
  return BY_ID.has(id as UpgradeId);
}

export function zeroLevels(): Levels {
  const levels = {} as Levels;
  for (const id of UPGRADE_IDS) levels[id] = 0;
  return levels;
}

/** Cost of the next level when `levelsOwned` are owned: round(base x growth ^ levelsOwned). */
export function cost(id: UpgradeId, levelsOwned: number): number {
  const def = upgradeDef(id);
  return Math.round(def.baseCost * def.growth ** levelsOwned);
}

export function isMaxed(levels: Levels, id: UpgradeId): boolean {
  return levels[id] >= upgradeDef(id).maxLevel;
}

/** True when every requirement of the upgrade is met. */
export function isUnlocked(levels: Levels, id: UpgradeId): boolean {
  for (const need of upgradeDef(id).requires) {
    if (levels[need.id] < need.level) return false;
  }
  return true;
}

/** Cost of the next level, or Infinity when the upgrade is maxed. */
export function nextCost(levels: Levels, id: UpgradeId): number {
  return isMaxed(levels, id) ? Number.POSITIVE_INFINITY : cost(id, levels[id]);
}

export type NodeState = 'locked' | 'available' | 'affordable' | 'maxed';

/** The four states a node shows on the Tree screen. */
export function nodeState(levels: Levels, bank: number, id: UpgradeId): NodeState {
  if (isMaxed(levels, id)) return 'maxed';
  if (!isUnlocked(levels, id)) return 'locked';
  return bank >= cost(id, levels[id]) ? 'affordable' : 'available';
}

export function canBuy(levels: Levels, bank: number, id: UpgradeId): boolean {
  return nodeState(levels, bank, id) === 'affordable';
}

/** Buys one level if it is unlocked, not maxed and affordable. Returns whether it did. */
export function purchase(game: { bank: number; levels: Levels }, id: UpgradeId): boolean {
  if (!canBuy(game.levels, game.bank, id)) return false;
  game.bank -= cost(id, game.levels[id]);
  game.levels[id]++;
  return true;
}

/** "Pulse Power 3", or "Overcharge 1 and Deep Veins 2". Empty with no requirement. */
export function requirementText(id: UpgradeId): string {
  return upgradeDef(id)
    .requires.map((need) => `${upgradeDef(need.id).name} ${need.level}`)
    .join(' and ');
}

/** How many upgrades can be bought right now. */
export function affordableCount(levels: Levels, bank: number): number {
  let n = 0;
  for (const id of UPGRADE_IDS) {
    if (canBuy(levels, bank, id)) n++;
  }
  return n;
}
