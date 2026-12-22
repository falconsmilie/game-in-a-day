import { describe, expect, it } from 'vitest';
import { balance } from '../src/rules/balance';
import { CRYSTAL_KINDS, kindIndex } from '../src/rules/crystals';
import { bankRun, newGame } from '../src/rules/game';
import {
  coreProgress,
  createRun,
  EventType,
  fieldCount,
  placeCrystal,
  type RunInput,
  type RunState,
  step,
} from '../src/rules/run';
import { deriveStats } from '../src/rules/stats';
import { type Levels, zeroLevels } from '../src/rules/upgrades';
import { addPiece, advance, DT, ofType, upgradedRun } from './helpers';

const COMMON = kindIndex('common');
const DENSE = kindIndex('dense');
const VOLATILE = kindIndex('volatile');
const CORE = kindIndex('core');

/** The centre of the playfield, where the Core sits. */
const CENTRE: RunInput = { x: 640, y: 400 };
const NO_PULSE = { pulseInterval: 100000 };

function coreRun(levels: Partial<Levels> = {}, seed = 1): RunState {
  return createRun(seed, deriveStats({ ...zeroLevels(), core: 1, ...levels }));
}

function coreOf(state: RunState) {
  return state.crystals[state.coreSlot];
}

/** An empty field with only a Core on it, placed by hand. */
function loneCore(levels: Partial<Levels>, overrides = {}): RunState {
  const state = upgradedRun(levels, overrides);
  state.coreSlot = placeCrystal(state, CORE, CENTRE.x, CENTRE.y);
  return state;
}

describe('the Core', () => {
  it('has the spec numbers', () => {
    expect(CRYSTAL_KINDS[CORE]).toMatchObject({ hp: 50000, shards: 0, weight: 0, radius: 110 });
  });

  it('is not in a run without Core Breaker', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const state = createRun(seed);
      expect(state.coreSlot).toBe(-1);
      expect(state.crystals.some((c) => c.active && c.kind === CORE)).toBe(false);
      expect(coreProgress(state)).toBe(0);
    }
  });

  it('sits at the centre of the playfield from the start of every run', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const state = coreRun({}, seed);
      expect(state.coreSlot).toBeGreaterThanOrEqual(0);
      expect(coreOf(state)).toMatchObject({
        active: true,
        kind: CORE,
        x: 640,
        y: 400,
        hp: 50000,
        maxHp: 50000,
        radius: 110,
      });
    }
  });

  it('does not count toward the field cap', () => {
    const state = coreRun();
    expect(fieldCount(state)).toBe(12);
    expect(state.crystalCount).toBe(13);
    const dense = coreRun({ dense: 8 });
    expect(fieldCount(dense)).toBe(52);
  });

  it('keeps other crystals 150 px away, at the start and as the field refills', () => {
    const clearance = balance.core.clearance;
    for (let seed = 1; seed <= 15; seed++) {
      const state = coreRun({ dense: 8, deep: 3 }, seed);
      // Play a while with the pulse in a corner, so crystals shatter and respawn.
      advance(state, 6, { x: 200, y: 250 });
      for (const c of state.crystals) {
        if (!c.active || c.kind === CORE) continue;
        const gap = Math.hypot(c.x - 640, c.y - 400) - c.radius;
        expect(gap).toBeGreaterThanOrEqual(clearance - 1e-9);
      }
    }
  });

  it('is damaged by the pulse', () => {
    const state = loneCore({ power: 4 });
    // 150 px from the centre: the pulse (70 px) overlaps the Core (110 px).
    advance(state, 0.45, { x: 790, y: 400 });
    expect(coreOf(state).hp).toBe(49995);
    expect(coreProgress(state)).toBeCloseTo(5 / 50000, 12);
  });

  it('reports a Core hit as a Hit event of the Core kind', () => {
    const state = loneCore({ power: 4 });
    const hits = ofType(advance(state, 0.45, CENTRE), EventType.Hit);
    expect(hits.length).toBe(1);
    expect(hits[0]).toMatchObject({ kind: CORE, slot: state.coreSlot, value: 5 });
  });

  it('is damaged by arcs', () => {
    const state = loneCore({ power: 3, chain: 1 });
    // The pulse hits a crystal well away from the Core; the arc then reaches the Core.
    const cursor = { x: 900, y: 400 };
    placeCrystal(state, DENSE, cursor.x, cursor.y);
    const arcs = ofType(advance(state, 0.45, cursor), EventType.Arc);
    expect(arcs.map((a) => a.slot)).toEqual([state.coreSlot]);
    expect(coreOf(state).hp).toBe(49998);
  });

  it('is damaged by drones', () => {
    const state = loneCore({ power: 3, drones: 1 }, NO_PULSE);
    advance(state, 0.85, { x: 900, y: 400 });
    expect(coreOf(state).hp).toBe(49998);
  });

  it('takes no damage from Volatile blasts', () => {
    const state = loneCore({}, { pulseDamage: 6 });
    // 200 px from the centre: the blast (120 px) overlaps the Core, the pulse does not.
    placeCrystal(state, VOLATILE, 840, 400);
    const events = advance(state, 0.45, { x: 840, y: 400 });
    expect(ofType(events, EventType.Blast).length).toBe(1);
    expect(coreOf(state).hp).toBe(50000);
  });

  it('takes no damage from Shockwave', () => {
    const state = loneCore({ shock: 5 }, { pulseDamage: 14 });
    placeCrystal(state, DENSE, 820, 400);
    const events = advance(state, 0.45, { x: 840, y: 400 });
    expect(ofType(events, EventType.Shock).length).toBe(1);
    expect(coreOf(state).hp).toBe(50000);
  });

  it('starts every run at full HP', () => {
    const first = coreRun();
    advance(first, 5, CENTRE);
    expect(coreOf(first).hp).toBeLessThan(50000);
    const second = coreRun();
    expect(coreOf(second).hp).toBe(50000);
    expect(coreProgress(second)).toBe(0);
  });

  it('lets other crystals keep spawning and paying out', () => {
    // Seed 2: its starting field has a crystal within reach of the parked pulse.
    const state = coreRun({}, 2);
    advance(state, 20, { x: 200, y: 250 });
    // The pulse is nowhere near the Core, yet the run earns shards as usual.
    expect(coreOf(state).hp).toBe(50000);
    expect(state.shattered).toBeGreaterThan(0);
    let live = state.shards;
    for (const p of state.pieces) if (p.active) live += p.value;
    expect(live).toBeGreaterThan(0);
    expect(fieldCount(state)).toBeGreaterThan(0);
  });
});

describe('breaking the Core', () => {
  function nearlyBroken(): RunState {
    const state = loneCore({ power: 4 });
    coreOf(state).hp = 3;
    return state;
  }

  it('ends the run in the same step, with a CoreBreak event', () => {
    const state = nearlyBroken();
    let events = step(state, DT, CENTRE);
    while (state.pulseCount === 0) events = step(state, DT, CENTRE);
    const seen = Array.from({ length: events.count }, (_, i) => ({ ...events.items[i] }));

    expect(ofType(seen, EventType.CoreBreak).length).toBe(1);
    expect(ofType(seen, EventType.CoreBreak)[0]).toMatchObject({ kind: CORE, x: 640, y: 400 });
    expect(ofType(seen, EventType.TimeUp).length).toBe(1);
    expect(state.coreBroken).toBe(true);
    expect(state.ended).toBe(true);
    expect(coreProgress(state)).toBe(1);
    expect(state.crystals[state.coreSlot].active).toBe(false);
    // Stopped well before the timer: the 45 s run ended on its first pulse.
    expect(state.elapsed).toBeLessThan(0.5);
  });

  it('drops nothing and is not part of the combo or the shatter count', () => {
    const state = nearlyBroken();
    advance(state, 0.45, CENTRE);
    expect(state.shattered).toBe(0);
    expect(state.combo).toBe(0);
    expect(state.pieceCount).toBe(0);
    expect(state.shards).toBe(0);
  });

  it('sweeps loose pieces at 50%, like time-up', () => {
    const state = nearlyBroken();
    addPiece(state, 1100, 600, 10);
    advance(state, 0.45, CENTRE);
    expect(state.ended).toBe(true);
    expect(state.shards).toBe(5);
    expect(state.sweptShards).toBe(5);
  });

  it('does nothing more once the run has ended', () => {
    const state = nearlyBroken();
    advance(state, 0.45, CENTRE);
    const elapsed = state.elapsed;
    expect(advance(state, 2, CENTRE).length).toBe(0);
    expect(state.elapsed).toBe(elapsed);
  });

  it('can be finished by an arc or a drone', () => {
    const byArc = loneCore({ power: 3, chain: 1 });
    coreOf(byArc).hp = 1;
    placeCrystal(byArc, DENSE, 900, 400);
    advance(byArc, 0.45, { x: 900, y: 400 });
    expect(byArc.coreBroken).toBe(true);

    const byDrone = loneCore({ power: 3, drones: 1 }, NO_PULSE);
    coreOf(byDrone).hp = 1;
    advance(byDrone, 0.85, { x: 900, y: 400 });
    expect(byDrone.coreBroken).toBe(true);
    expect(byDrone.ended).toBe(true);
  });

  it('is within reach of a fully upgraded player in one run', () => {
    const levels = zeroLevels();
    Object.assign(levels, {
      power: 10,
      quick: 8,
      flaw: 5,
      fracture: 5,
      overcharge: 5,
      wide: 8,
      chain: 5,
      shock: 5,
      seeds: 3,
      giant: 3,
      value: 10,
      magnet: 5,
      gilded: 5,
      momentum: 5,
      rich: 5,
      time: 6,
      dense: 8,
      drones: 4,
      deep: 3,
      overtime: 3,
      core: 1,
    });
    const state = createRun(5, deriveStats(levels));
    while (!state.ended) step(state, DT, CENTRE);
    expect(state.coreBroken).toBe(true);
    expect(state.timeLeft).toBeGreaterThan(0);
  });
});

describe('banking a Core attempt', () => {
  it('saves the best attempt as the percent of HP removed', () => {
    const game = newGame();
    const first = loneCore({ power: 4 });
    coreOf(first).hp = 50000 * 0.6;
    first.ended = true;
    bankRun(game, first);
    expect(game.stats.coreBestPercent).toBeCloseTo(40, 10);
    expect(game.stats.won).toBe(false);

    // A worse attempt does not lower it.
    const second = loneCore({ power: 4 });
    coreOf(second).hp = 50000 * 0.9;
    second.ended = true;
    bankRun(game, second);
    expect(game.stats.coreBestPercent).toBeCloseTo(40, 10);
  });

  it('marks the game as won when the Core breaks', () => {
    const game = newGame();
    const state = loneCore({ power: 4 });
    coreOf(state).hp = 3;
    addPiece(state, 1100, 600, 10);
    advance(state, 0.45, CENTRE);
    const summary = bankRun(game, state);
    expect(summary.coreBroken).toBe(true);
    expect(summary.shards).toBe(5);
    expect(game.stats.won).toBe(true);
    expect(game.stats.coreBestPercent).toBe(100);
    expect(game.bank).toBe(5);
  });

  it('leaves the Core stats alone in a run without a Core', () => {
    const game = newGame();
    const state = upgradedRun({}, { pulseDamage: 3 });
    placeCrystal(state, COMMON, 400, 400);
    advance(state, 0.45, { x: 400, y: 400 });
    state.ended = true;
    const summary = bankRun(game, state);
    expect(summary.coreBroken).toBe(false);
    expect(game.stats.coreBestPercent).toBe(0);
    expect(game.stats.won).toBe(false);
  });
});
