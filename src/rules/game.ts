import { coreProgress, type RunState } from './run';
import { type Levels, UPGRADE_IDS, zeroLevels } from './upgrades';

export type Quality = 'high' | 'low';

export interface GameStats {
  runs: number;
  /** Every shard ever banked. */
  totalShards: number;
  bestCombo: number;
  /** Most shards banked from one run. */
  bestRun: number;
  /** Best Core attempt, as the percent of its HP removed. */
  coreBestPercent: number;
  /** Real seconds spent in runs and on the Tree screen. */
  playSeconds: number;
  won: boolean;
}

export interface GameSettings {
  muted: boolean;
  quality: Quality;
  shake: boolean;
}

/** The one game state. Everything that outlives a run is in here, and `save.ts` stores it. */
export interface GameState {
  version: number;
  bank: number;
  levels: Levels;
  stats: GameStats;
  settings: GameSettings;
}

export const GAME_VERSION = 1;

export function newStats(): GameStats {
  return {
    runs: 0,
    totalShards: 0,
    bestCombo: 0,
    bestRun: 0,
    coreBestPercent: 0,
    playSeconds: 0,
    won: false,
  };
}

export function newSettings(): GameSettings {
  return { muted: false, quality: 'high', shake: true };
}

export function newGame(): GameState {
  return {
    version: GAME_VERSION,
    bank: 0,
    levels: zeroLevels(),
    stats: newStats(),
    settings: newSettings(),
  };
}

/** True once there is anything a reset would lose: a finished run, shards or an upgrade. */
export function hasProgress(game: GameState): boolean {
  if (game.stats.runs > 0 || game.bank > 0) return true;
  for (const id of UPGRADE_IDS) {
    if (game.levels[id] > 0) return true;
  }
  return false;
}

/** Wipes the bank, the upgrades and the stats in place. Settings belong to the player and stay. */
export function resetProgress(game: GameState): void {
  game.version = GAME_VERSION;
  game.bank = 0;
  game.levels = zeroLevels();
  game.stats = newStats();
}

export interface RunSummary {
  /** Whole shards added to the bank. */
  shards: number;
  shattered: number;
  bestCombo: number;
  /** This run beat the best earlier run. Never set on the first run. */
  newBest: boolean;
  /** The Core broke in this run: the game is won. */
  coreBroken: boolean;
}

/**
 * Adds a finished run to the game: the run total is floored into the bank and the lifetime
 * stats are updated. Call it once per run, after the run has ended.
 */
export function bankRun(game: GameState, run: RunState): RunSummary {
  const stats = game.stats;
  const shards = Math.floor(run.shards);
  const newBest = stats.runs > 0 && shards > stats.bestRun;

  game.bank += shards;
  stats.runs++;
  stats.totalShards += shards;
  if (shards > stats.bestRun) stats.bestRun = shards;
  if (run.bestCombo > stats.bestCombo) stats.bestCombo = run.bestCombo;
  const corePercent = coreProgress(run) * 100;
  if (corePercent > stats.coreBestPercent) stats.coreBestPercent = corePercent;
  if (run.coreBroken) stats.won = true;

  return {
    shards,
    shattered: run.shattered,
    bestCombo: run.bestCombo,
    newBest,
    coreBroken: run.coreBroken,
  };
}
