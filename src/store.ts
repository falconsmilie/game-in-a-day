import { type GameState, resetProgress as resetGame } from './rules/game';
import { parseSave, SAVE_KEY, serialise } from './rules/save';

function read(): string | null {
  try {
    return window.localStorage.getItem(SAVE_KEY);
  } catch {
    // Storage can be blocked (private mode, sandboxed frame). The game still plays.
    return null;
  }
}

/**
 * The one game state, loaded once when the page starts. It is changed in place, so every
 * module that imports it sees the same bank, levels, stats and settings.
 */
export const game: GameState = parseSave(read());

export function saveGame(): void {
  try {
    window.localStorage.setItem(SAVE_KEY, serialise(game));
  } catch {
    // A full or blocked store must not stop the game; progress then lasts for this visit.
  }
}

/** Wipes the bank, the upgrades and the stats, keeps the settings, and saves. */
export function resetProgress(): void {
  resetGame(game);
  saveGame();
}
