import {
  clearField,
  createRun,
  type EventType,
  type RunEvent,
  type RunInput,
  type RunState,
  step,
} from '../src/rules/run';
import { baseStats, deriveStats, type RunStats } from '../src/rules/stats';
import { type Levels, zeroLevels } from '../src/rules/upgrades';

export const DT = 1 / 60;

/** A run with no crystals and no spawning, so a test controls exactly what is on the field. */
export function emptyRun(overrides: Partial<RunStats> = {}, seed = 1): RunState {
  const state = createRun(seed, { ...baseStats(), spawnRate: 0, ...overrides });
  clearField(state);
  return state;
}

/**
 * An empty run with the stats that a set of upgrade levels gives, so a test shows what the
 * upgrade itself does. `overrides` then replaces single stats.
 */
export function upgradedRun(
  levels: Partial<Levels>,
  overrides: Partial<RunStats> = {},
  seed = 1,
): RunState {
  const stats = deriveStats({ ...zeroLevels(), ...levels });
  return emptyRun({ ...stats, spawnRate: 0, ...overrides }, seed);
}

/** Steps at 60 Hz for `seconds` and returns copies of every event seen. */
export function advance(state: RunState, seconds: number, input: RunInput): RunEvent[] {
  const seen: RunEvent[] = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const events = step(state, DT, input);
    for (let e = 0; e < events.count; e++) seen.push({ ...events.items[e] });
  }
  return seen;
}

export function ofType(events: RunEvent[], type: EventType): RunEvent[] {
  return events.filter((e) => e.type === type);
}

/** Puts one resting, collectable piece on the field. */
export function addPiece(state: RunState, x: number, y: number, value: number): void {
  const piece = state.pieces.find((p) => !p.active);
  if (!piece) throw new Error('no free piece slot');
  piece.active = true;
  piece.x = x;
  piece.y = y;
  piece.vx = 0;
  piece.vy = 0;
  piece.speed = 0;
  piece.value = value;
  // Past the scatter phase, so the magnet rules apply at once.
  piece.age = 1;
  state.pieceCount++;
}
