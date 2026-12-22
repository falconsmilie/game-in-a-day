import { describe, expect, it } from 'vitest';
import { balance } from '../src/rules/balance';
import { CRYSTAL_KINDS, kindIndex } from '../src/rules/crystals';
import {
  comboMultiplier,
  createRun,
  EventType,
  expireTimer,
  MAX_CRYSTALS,
  MAX_PIECES,
  pieceCountFor,
  placeCrystal,
  type RunInput,
  type RunState,
  step,
} from '../src/rules/run';
import { baseStats } from '../src/rules/stats';
import { addPiece, advance, DT, emptyRun, ofType } from './helpers';

const COMMON = kindIndex('common');
const DENSE = kindIndex('dense');
const VOLATILE = kindIndex('volatile');

const CURSOR: RunInput = { x: 400, y: 400 };
/** Far from CURSOR: outside the pulse, every blast and the magnet. */
const FAR: RunInput = { x: 1100, y: 600 };

function activeCrystals(state: RunState) {
  return state.crystals.filter((c) => c.active);
}

describe('crystal table', () => {
  it('has the three starting kinds with the spec numbers', () => {
    expect(CRYSTAL_KINDS.slice(0, 3).map((k) => k.id)).toEqual(['common', 'dense', 'volatile']);
    expect(CRYSTAL_KINDS[COMMON]).toMatchObject({ hp: 3, shards: 1, weight: 70, radius: 16 });
    expect(CRYSTAL_KINDS[DENSE]).toMatchObject({ hp: 14, shards: 4, weight: 20, radius: 24 });
    expect(CRYSTAL_KINDS[VOLATILE]).toMatchObject({
      hp: 6,
      shards: 2,
      weight: 10,
      radius: 18,
      blastDamageMult: 3,
      blastRadius: 120,
    });
  });
});

describe('spawning', () => {
  it('starts with the field filled to its cap', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(createRun(seed).crystalCount).toBe(12);
    }
  });

  it('keeps every crystal inside the playfield margin', () => {
    const { width, height, hudHeight, margin } = balance.field;
    for (let seed = 1; seed <= 20; seed++) {
      for (const c of activeCrystals(createRun(seed))) {
        expect(c.x - c.radius).toBeGreaterThanOrEqual(margin);
        expect(c.x + c.radius).toBeLessThanOrEqual(width - margin);
        expect(c.y - c.radius).toBeGreaterThanOrEqual(hudHeight + margin);
        expect(c.y + c.radius).toBeLessThanOrEqual(height - margin);
      }
    }
  });

  it('keeps crystals at least both radii plus 8 px apart', () => {
    const state = createRun(5, { ...baseStats(), fieldCap: 54 });
    const all = activeCrystals(state);
    expect(all.length).toBeGreaterThan(40);
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const dist = Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y);
        expect(dist).toBeGreaterThanOrEqual(all[i].radius + all[j].radius + 8);
      }
    }
  });

  it('spawns at double rate below half the cap, then at the base rate', () => {
    const state = emptyRun({ spawnRate: 3, pulseInterval: 1000 });
    // Below 6 of 12 the rate is 6 per second. Checkpoints sit away from spawn instants.
    advance(state, 0.9, FAR);
    expect(state.crystalCount).toBe(5);
    advance(state, 0.15, FAR);
    expect(state.crystalCount).toBe(6);
    // From 6 up the rate is 3 per second: 0.2 owed + 3.0 gives three more.
    advance(state, 1, FAR);
    expect(state.crystalCount).toBe(9);
  });

  it('never goes over the cap', () => {
    const state = emptyRun({ spawnRate: 3, pulseInterval: 1000 });
    advance(state, 10, FAR);
    expect(state.crystalCount).toBe(12);
  });

  it('picks kinds by weight', () => {
    const counts = [0, 0, 0];
    for (let seed = 1; seed <= 200; seed++) {
      for (const c of activeCrystals(createRun(seed))) counts[c.kind]++;
    }
    const total = counts[0] + counts[1] + counts[2];
    expect(counts[COMMON] / total).toBeCloseTo(0.7, 1);
    expect(counts[DENSE] / total).toBeCloseTo(0.2, 1);
    expect(counts[VOLATILE] / total).toBeCloseTo(0.1, 1);
  });

  it('never spawns a kind with zero weight', () => {
    const stats = baseStats();
    stats.spawnWeights[DENSE] = 0;
    stats.spawnWeights[VOLATILE] = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const c of activeCrystals(createRun(seed, stats))) expect(c.kind).toBe(COMMON);
    }
  });

  it('emits a Spawn event for each new crystal', () => {
    const state = emptyRun({ spawnRate: 3, pulseInterval: 1000 });
    const spawns = ofType(advance(state, 1, FAR), EventType.Spawn);
    expect(spawns.length).toBe(state.crystalCount);
  });
});

describe('pulse', () => {
  it('fires every 0.40 s', () => {
    const state = emptyRun();
    const pulses = ofType(advance(state, 2.1, CURSOR), EventType.Pulse);
    expect(pulses.length).toBe(5);
    expect(state.pulseCount).toBe(5);
  });

  it('fires the first pulse 0.40 s into the run, at the pointer', () => {
    const state = emptyRun();
    let events = step(state, DT, CURSOR);
    while (events.count === 0) events = step(state, DT, CURSOR);
    expect(events.items[0].type).toBe(EventType.Pulse);
    expect(events.items[0]).toMatchObject({ x: 400, y: 400, value: 70, count: 0 });
    expect(state.elapsed).toBeGreaterThanOrEqual(0.4 - 1e-9);
    expect(state.elapsed).toBeLessThan(0.4 + DT + 1e-9);
  });

  it('follows the pointer with no smoothing', () => {
    const state = emptyRun();
    step(state, DT, { x: 123, y: 456 });
    expect(state.cursorX).toBe(123);
    expect(state.cursorY).toBe(456);
  });

  it('hits a crystal whose circle touches the pulse circle', () => {
    const state = emptyRun();
    // Common radius 16, pulse radius 70: the reach is 86 px between centres.
    const touching = placeCrystal(state, COMMON, CURSOR.x + 86, CURSOR.y);
    const outside = placeCrystal(state, COMMON, CURSOR.x, CURSOR.y + 86.5);
    advance(state, 0.45, CURSOR);
    expect(state.crystals[touching].hp).toBe(2);
    expect(state.crystals[outside].hp).toBe(3);
  });

  it('deals pulse damage to every crystal in range and reports the hits', () => {
    const state = emptyRun();
    placeCrystal(state, DENSE, CURSOR.x - 30, CURSOR.y);
    placeCrystal(state, DENSE, CURSOR.x + 30, CURSOR.y);
    placeCrystal(state, DENSE, FAR.x, FAR.y);
    const events = advance(state, 0.45, CURSOR);
    expect(ofType(events, EventType.Pulse)[0].count).toBe(2);
    const hits = ofType(events, EventType.Hit);
    expect(hits.length).toBe(2);
    expect(hits.every((h) => h.value === 1 && !h.crit)).toBe(true);
    expect(activeCrystals(state).map((c) => c.hp)).toEqual([13, 13, 14]);
  });

  it('scales with pulse damage', () => {
    const state = emptyRun({ pulseDamage: 5 });
    const slot = placeCrystal(state, DENSE, CURSOR.x, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.crystals[slot].hp).toBe(9);
  });

  it('never crits at the base chance of 0', () => {
    const state = createRun(3);
    const events = advance(state, 10, CURSOR);
    expect(ofType(events, EventType.Hit).some((h) => h.crit)).toBe(false);
  });

  it('multiplies a critical hit by the crit multiplier', () => {
    const state = emptyRun({ critChance: 1, critMult: 2, pulseDamage: 3 });
    const slot = placeCrystal(state, DENSE, CURSOR.x, CURSOR.y);
    const hits = ofType(advance(state, 0.45, CURSOR), EventType.Hit);
    expect(hits[0]).toMatchObject({ value: 6, crit: true });
    expect(state.crystals[slot].hp).toBe(8);
  });
});

describe('shattering and drops', () => {
  it('shatters a Common on the third pulse', () => {
    const state = emptyRun();
    const slot = placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    // Two pulses, at 0.4 s and 0.8 s, leave it standing.
    advance(state, 0.85, CURSOR);
    expect(state.crystals[slot].active).toBe(true);
    const events = advance(state, 0.4, CURSOR);
    expect(state.crystals[slot].active).toBe(false);
    expect(state.shattered).toBe(1);
    expect(state.crystalCount).toBe(0);
    expect(ofType(events, EventType.Shatter).length).toBe(1);
    expect(state.firstShatterAt).toBeGreaterThan(1.19);
    expect(state.firstShatterAt).toBeLessThan(1.25);
  });

  it('breaks a drop into clamp(ceil(log2(value + 1)), 1, 6) pieces', () => {
    expect(pieceCountFor(0)).toBe(1);
    expect(pieceCountFor(1)).toBe(1);
    expect(pieceCountFor(2)).toBe(2);
    expect(pieceCountFor(6)).toBe(3);
    expect(pieceCountFor(30)).toBe(5);
    expect(pieceCountFor(240)).toBe(6);
    expect(pieceCountFor(1800)).toBe(6);
  });

  it('drops the crystal value as equal pieces, fixed at shatter time', () => {
    const state = emptyRun({ pulseDamage: 14 });
    placeCrystal(state, DENSE, FAR.x, FAR.y);
    // Pulse at the crystal, then leave at once so nothing is collected.
    const events = advance(state, 0.45, FAR);
    const shatter = ofType(events, EventType.Shatter)[0];
    // 4 shards x combo multiplier 1.05 for the first shatter.
    expect(shatter.value).toBeCloseTo(4.2, 10);
    expect(shatter.count).toBe(1);
    advance(state, 0.1, CURSOR);
    const pieces = state.pieces.filter((p) => p.active);
    expect(pieces.length).toBe(3);
    expect(state.pieceCount).toBe(3);
    for (const p of pieces) expect(p.value).toBeCloseTo(1.4, 10);
  });

  it('applies the shard value multiplier', () => {
    const state = emptyRun({ pulseDamage: 14, shardValueMult: 2 });
    placeCrystal(state, DENSE, FAR.x, FAR.y);
    const shatter = ofType(advance(state, 0.45, FAR), EventType.Shatter)[0];
    expect(shatter.value).toBeCloseTo(8.4, 10);
  });

  it('banks a drop at once when the piece cap is reached', () => {
    const state = emptyRun({ pulseDamage: 3 });
    for (let i = 0; i < MAX_PIECES; i++) addPiece(state, 40, 700, 0);
    placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.shattered).toBe(1);
    expect(state.pieceCount).toBe(MAX_PIECES);
    expect(state.shards).toBeCloseTo(1.05, 10);
  });
});

describe('volatile blasts and cascades', () => {
  it('deals 3 x pulse damage to crystals within 120 px', () => {
    const state = emptyRun({ pulseDamage: 6 });
    placeCrystal(state, VOLATILE, CURSOR.x, CURSOR.y);
    // Dense radius 24: the blast reaches 144 px between centres.
    const inside = placeCrystal(state, DENSE, CURSOR.x + 144, CURSOR.y);
    const outside = placeCrystal(state, DENSE, CURSOR.x, CURSOR.y - 145);
    const events = advance(state, 0.45, CURSOR);
    const blasts = ofType(events, EventType.Blast);
    expect(blasts.length).toBe(1);
    expect(blasts[0]).toMatchObject({ x: CURSOR.x, y: CURSOR.y, value: 120 });
    // The pulse (radius 70) reaches neither Dense; only the blast does. 3 x 6 = 18.
    const blastHits = ofType(events, EventType.Hit).filter((h) => h.slot === inside);
    expect(blastHits.length).toBe(1);
    expect(blastHits[0].value).toBe(18);
    expect(state.crystals[inside].active).toBe(false);
    expect(state.crystals[outside].hp).toBe(14);
  });

  it('chains through other Volatiles inside one step, each crystal shattering once', () => {
    const state = emptyRun();
    const first = placeCrystal(state, VOLATILE, CURSOR.x, CURSOR.y);
    state.crystals[first].hp = 1;
    // Out of the pulse, inside the first blast; weak enough for a blast of 3 to finish.
    const second = placeCrystal(state, VOLATILE, CURSOR.x + 130, CURSOR.y);
    state.crystals[second].hp = 3;
    // Inside both blasts: must still shatter only once.
    const between = placeCrystal(state, COMMON, CURSOR.x + 100, CURSOR.y - 60);
    // Reached only by the second blast.
    const chained = placeCrystal(state, COMMON, CURSOR.x + 240, CURSOR.y);
    // Inside the second blast but too tough: damaged, not shattered.
    const tough = placeCrystal(state, DENSE, CURSOR.x + 130, CURSOR.y + 100);
    const untouched = placeCrystal(state, COMMON, FAR.x, FAR.y);

    // Step to just before the first pulse, then take the single step that fires it.
    let events = step(state, DT, CURSOR);
    while (state.pulseCount === 0) events = step(state, DT, CURSOR);

    const seen = Array.from({ length: events.count }, (_, i) => ({ ...events.items[i] }));
    expect(ofType(seen, EventType.Blast).length).toBe(2);
    expect(
      ofType(seen, EventType.Shatter)
        .map((e) => e.slot)
        .sort(),
    ).toEqual([first, second, between, chained].sort());
    expect(state.shattered).toBe(4);
    expect(state.combo).toBe(4);
    expect(state.crystals[tough].hp).toBe(11);
    expect(state.crystals[untouched].hp).toBe(3);
    expect(ofType(seen, EventType.Hit).some((h) => h.crit)).toBe(false);
  });

  it('never lets a blast crit', () => {
    const state = emptyRun({ critChance: 1, pulseDamage: 6 });
    placeCrystal(state, VOLATILE, CURSOR.x, CURSOR.y);
    const victim = placeCrystal(state, DENSE, CURSOR.x + 140, CURSOR.y);
    const hits = ofType(advance(state, 0.45, CURSOR), EventType.Hit);
    const blastHit = hits.find((h) => h.slot === victim);
    expect(blastHit).toMatchObject({ value: 18, crit: false });
  });

  it('survives a field packed with Volatiles going off together', () => {
    const state = emptyRun({ pulseDamage: 6 });
    for (let i = 0; i < MAX_CRYSTALS; i++) {
      placeCrystal(state, VOLATILE, 100 + (i % 8) * 60, 150 + Math.floor(i / 8) * 60);
    }
    advance(state, 0.45, { x: 100, y: 150 });
    expect(state.shattered).toBe(MAX_CRYSTALS);
    expect(state.crystalCount).toBe(0);
  });
});

describe('combo', () => {
  it('adds 1 per shatter and pays each drop at the multiplier it reaches', () => {
    const state = emptyRun({ pulseDamage: 3 });
    placeCrystal(state, COMMON, FAR.x - 20, FAR.y);
    placeCrystal(state, COMMON, FAR.x + 20, FAR.y);
    const shatters = ofType(advance(state, 0.45, FAR), EventType.Shatter);
    expect(state.combo).toBe(2);
    expect(state.bestCombo).toBe(2);
    expect(shatters.map((s) => s.count)).toEqual([1, 2]);
    expect(shatters[0].value).toBeCloseTo(1.05, 10);
    expect(shatters[1].value).toBeCloseTo(1.1, 10);
    expect(comboMultiplier(state)).toBeCloseTo(1.1, 10);
  });

  it('resets after 1.5 s without a shatter and keeps the best', () => {
    const state = emptyRun({ pulseDamage: 3 });
    placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.combo).toBe(1);
    advance(state, 1.4, CURSOR);
    expect(state.combo).toBe(1);
    advance(state, 0.2, CURSOR);
    expect(state.combo).toBe(0);
    expect(state.bestCombo).toBe(1);
  });

  it('is kept alive by a shatter inside the window', () => {
    const state = emptyRun({ pulseDamage: 3 });
    placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    advance(state, 0.45, CURSOR);
    advance(state, 1.0, CURSOR);
    placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    // Pulses land at 0.4 s steps: the second shatter is at 1.6 s, 1.2 s after the first.
    advance(state, 0.4, CURSOR);
    expect(state.combo).toBe(2);
    expect(state.elapsed).toBeCloseTo(1.85, 6);
    // The window now runs from 1.6 s to 3.1 s.
    advance(state, 1.2, CURSOR);
    expect(state.combo).toBe(2);
    advance(state, 0.1, CURSOR);
    expect(state.combo).toBe(0);
  });

  it('caps the multiplier at x2', () => {
    const state = emptyRun();
    state.combo = 20;
    expect(comboMultiplier(state)).toBe(2);
    state.combo = 75;
    expect(comboMultiplier(state)).toBe(2);
  });

  it('reports each multiple of 10', () => {
    const state = emptyRun({ pulseDamage: 3 });
    for (let i = 0; i < 21; i++) {
      placeCrystal(state, COMMON, CURSOR.x + (i % 7) * 10 - 30, CURSOR.y + Math.floor(i / 7) * 10);
    }
    const milestones = ofType(advance(state, 0.45, CURSOR), EventType.ComboMilestone);
    expect(milestones.map((m) => m.count)).toEqual([10, 20]);
  });
});

describe('shard pieces and the magnet', () => {
  it('scatters a piece for 0.25 s before it can be collected', () => {
    const state = emptyRun({ pulseDamage: 3 });
    placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.shattered).toBe(1);
    // The piece spawned on top of the cursor, yet it is still loose mid-scatter.
    advance(state, 0.1, CURSOR);
    expect(state.pieceCount).toBe(1);
    expect(state.shards).toBe(0);
    const piece = state.pieces.find((p) => p.active);
    expect(Math.hypot((piece?.x ?? 0) - CURSOR.x, (piece?.y ?? 0) - CURSOR.y)).toBeGreaterThan(5);
  });

  it('pulls a piece inside the magnet radius to the cursor and adds its value at once', () => {
    const state = emptyRun();
    addPiece(state, CURSOR.x + 110, CURSOR.y, 7.5);
    const collects = ofType(advance(state, 0.5, CURSOR), EventType.Collect);
    expect(collects.length).toBe(1);
    expect(collects[0].value).toBe(7.5);
    expect(state.shards).toBe(7.5);
    expect(state.pieceCount).toBe(0);
    expect(state.piecesCollected).toBe(1);
  });

  it('leaves a piece outside the magnet radius where it is', () => {
    const state = emptyRun();
    addPiece(state, CURSOR.x + 121, CURSOR.y, 7.5);
    advance(state, 2, CURSOR);
    const piece = state.pieces.find((p) => p.active);
    expect(piece).toMatchObject({ x: CURSOR.x + 121, y: CURSOR.y });
    expect(state.shards).toBe(0);
  });

  it('collects a piece within 24 px', () => {
    const state = emptyRun();
    addPiece(state, CURSOR.x + 24, CURSOR.y, 1);
    step(state, DT, CURSOR);
    expect(state.shards).toBe(1);
  });

  it('never moves a piece faster than 1,400 px/s', () => {
    const state = emptyRun({ magnetRadius: 2000 });
    addPiece(state, 40, 700, 1);
    const piece = state.pieces.find((p) => p.active);
    let last = piece?.x ?? 0;
    let fastest = 0;
    for (let i = 0; i < 30; i++) {
      step(state, DT, { x: 1240, y: 700 });
      const x = piece?.x ?? 0;
      fastest = Math.max(fastest, (x - last) / DT);
      last = x;
    }
    expect(fastest).toBeGreaterThan(1300);
    expect(fastest).toBeLessThanOrEqual(1400 + 1e-6);
  });

  it('uses the magnet radius stat', () => {
    const state = emptyRun({ magnetRadius: 300 });
    addPiece(state, CURSOR.x + 250, CURSOR.y, 2);
    advance(state, 1, CURSOR);
    expect(state.shards).toBe(2);
  });

  it('collects the drop of a crystal shattered under the cursor', () => {
    const state = emptyRun({ pulseDamage: 3 });
    placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    advance(state, 2, CURSOR);
    expect(state.shards).toBeCloseTo(1.05, 10);
    expect(state.pieceCount).toBe(0);
  });
});

describe('timer and time-up', () => {
  function playToEnd(state: RunState, dt: number): number {
    let steps = 0;
    while (!state.ended) {
      step(state, dt, CURSOR);
      steps++;
      if (steps > 100000) throw new Error('run never ended');
    }
    return steps;
  }

  it('lasts 45 s of game time', () => {
    const state = createRun(1);
    playToEnd(state, DT);
    expect(Math.abs(state.elapsed - 45)).toBeLessThan(0.1);
    expect(state.elapsed).toBeCloseTo(45, 6);
    expect(state.timeLeft).toBe(0);
  });

  it('lasts 45 s of game time at any frame rate', () => {
    for (const dt of [1 / 30, 1 / 144, 0.0123]) {
      const state = createRun(2);
      playToEnd(state, dt);
      expect(state.elapsed).toBeCloseTo(45, 6);
    }
  });

  it('plays the final second at half speed', () => {
    const state = createRun(1);
    const steps = playToEnd(state, DT);
    // 44 s at full speed plus 1 s of game time over 2 s of real time.
    expect(steps * DT).toBeGreaterThan(45.9);
    expect(steps * DT).toBeLessThan(46.1);
  });

  it('uses the run length stat', () => {
    const state = createRun(1, { ...baseStats(), runSeconds: 50 });
    playToEnd(state, DT);
    expect(state.elapsed).toBeCloseTo(50, 6);
  });

  it('warns at 5 s left and then every second', () => {
    const state = createRun(1);
    const seen: { count: number; timeLeft: number }[] = [];
    while (!state.ended) {
      const events = step(state, DT, CURSOR);
      for (let i = 0; i < events.count; i++) {
        if (events.items[i].type === EventType.TimeWarning) {
          seen.push({ count: events.items[i].count, timeLeft: state.timeLeft });
        }
      }
    }
    expect(seen.map((w) => w.count)).toEqual([5, 4, 3, 2, 1]);
    for (const w of seen) expect(Math.abs(w.timeLeft - w.count)).toBeLessThan(DT + 1e-9);
  });

  it('sweeps loose pieces at 50% when time runs out', () => {
    const state = emptyRun();
    addPiece(state, FAR.x, FAR.y, 10);
    addPiece(state, FAR.x - 50, FAR.y, 4);
    state.shards = 3;
    expireTimer(state);
    const events = step(state, DT, CURSOR);
    const timeUp = ofType(
      Array.from({ length: events.count }, (_, i) => ({ ...events.items[i] })),
      EventType.TimeUp,
    );
    expect(timeUp.length).toBe(1);
    expect(timeUp[0]).toMatchObject({ value: 7, count: 2 });
    expect(state.ended).toBe(true);
    expect(state.shards).toBe(10);
    expect(state.sweptShards).toBe(7);
    expect(state.pieceCount).toBe(0);
  });

  it('stops the pulse and everything else once the run has ended', () => {
    const state = createRun(1);
    playToEnd(state, DT);
    const snapshot = JSON.stringify({ ...state, events: null });
    for (let i = 0; i < 120; i++) expect(step(state, DT, CURSOR).count).toBe(0);
    expect(JSON.stringify({ ...state, events: null })).toBe(snapshot);
  });

  it('ignores a zero or negative time step', () => {
    const state = createRun(1);
    expect(step(state, 0, CURSOR).count).toBe(0);
    expect(step(state, -1, CURSOR).count).toBe(0);
    expect(state.elapsed).toBe(0);
  });
});

describe('determinism', () => {
  /** A fixed, wandering pointer path: the same for every call. */
  function pointerAt(i: number, out: RunInput): RunInput {
    out.x = 640 + Math.sin(i * 0.013) * 520;
    out.y = 400 + Math.sin(i * 0.031 + 1) * 260;
    return out;
  }

  function play(seed: number): { trace: string[]; state: RunState } {
    const state = createRun(seed);
    const input: RunInput = { x: 0, y: 0 };
    const trace: string[] = [];
    let i = 0;
    while (!state.ended) {
      const events = step(state, DT, pointerAt(i, input));
      for (let e = 0; e < events.count; e++) {
        const ev = events.items[e];
        trace.push(`${i}:${ev.type}:${ev.slot}:${ev.kind}:${ev.x}:${ev.y}:${ev.value}:${ev.count}`);
      }
      i++;
    }
    return { trace, state };
  }

  it('gives identical results for the same seed and inputs', () => {
    const a = play(1234);
    const b = play(1234);
    expect(a.trace.length).toBeGreaterThan(100);
    expect(b.trace).toEqual(a.trace);
    expect(b.state.shards).toBe(a.state.shards);
    expect(b.state.shattered).toBe(a.state.shattered);
    expect(b.state.bestCombo).toBe(a.state.bestCombo);
    expect(b.state.rng.s).toBe(a.state.rng.s);
  });

  it('gives a different run for a different seed', () => {
    const a = play(1234);
    const b = play(1235);
    expect(b.trace).not.toEqual(a.trace);
  });

  it('earns shards on a full zero-upgrade run', () => {
    const { state } = play(1234);
    expect(state.shattered).toBeGreaterThan(0);
    expect(state.shards).toBeGreaterThan(0);
    expect(state.firstShatterAt).toBeGreaterThan(0);
  });
});
