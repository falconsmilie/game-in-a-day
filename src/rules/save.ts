import {
  GAME_VERSION,
  type GameSettings,
  type GameState,
  type GameStats,
  newGame,
  newSettings,
  newStats,
} from './game';
import { type Levels, UPGRADES, zeroLevels } from './upgrades';

/** The storage key of the one save (SPEC section 11). */
export const SAVE_KEY = 'plinkplinkboom.save.v1';

export function serialise(game: GameState): string {
  return JSON.stringify(game);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A finite number of at least 0, or the fallback. */
function count(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readLevels(raw: Record<string, unknown>): Levels {
  const levels = zeroLevels();
  // Only known upgrades are read, so an id from another version is dropped.
  for (const def of UPGRADES) {
    const level = raw[def.id];
    // A level that is not a whole number of at least 1 reads as level 0.
    if (typeof level === 'number' && Number.isInteger(level) && level > 0) {
      levels[def.id] = Math.min(level, def.maxLevel);
    }
  }
  return levels;
}

function readStats(raw: unknown): GameStats {
  const stats = newStats();
  if (!isRecord(raw)) return stats;
  stats.runs = Math.floor(count(raw.runs, 0));
  stats.totalShards = Math.floor(count(raw.totalShards, 0));
  stats.bestCombo = Math.floor(count(raw.bestCombo, 0));
  stats.bestRun = Math.floor(count(raw.bestRun, 0));
  stats.coreBestPercent = Math.min(100, count(raw.coreBestPercent, 0));
  stats.playSeconds = count(raw.playSeconds, 0);
  stats.won = flag(raw.won, false);
  return stats;
}

function readSettings(raw: unknown): GameSettings {
  const settings = newSettings();
  if (!isRecord(raw)) return settings;
  settings.muted = flag(raw.muted, settings.muted);
  settings.quality = raw.quality === 'low' ? 'low' : 'high';
  settings.shake = flag(raw.shake, settings.shake);
  return settings;
}

/**
 * Turns stored text back into a game. A missing, corrupt or unknown-version save gives a
 * fresh game and never throws. A save whose frame is sound keeps what can be read: missing
 * stats and settings take their defaults.
 */
export function parseSave(text: string | null | undefined): GameState {
  if (typeof text !== 'string' || text.length === 0) return newGame();

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return newGame();
  }
  if (!isRecord(raw)) return newGame();

  // Only one version exists. A later version migrates older saves here, step by step,
  // before the fields are read.
  if (raw.version !== GAME_VERSION) return newGame();

  const bank = raw.bank;
  if (typeof bank !== 'number' || !Number.isFinite(bank) || bank < 0) return newGame();
  if (!isRecord(raw.levels)) return newGame();

  return {
    version: GAME_VERSION,
    bank: Math.floor(bank),
    levels: readLevels(raw.levels),
    stats: readStats(raw.stats),
    settings: readSettings(raw.settings),
  };
}
