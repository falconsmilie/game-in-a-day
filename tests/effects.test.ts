import { describe, expect, it } from 'vitest';
import { kindIndex } from '../src/rules/crystals';
import {
  comboMultiplier,
  createRun,
  EventType,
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
const GILDED = kindIndex('gilded');
const AMETHYST = kindIndex('amethyst');
const RUBY = kindIndex('ruby');
const PRISM = kindIndex('prism');

const CURSOR: RunInput = { x: 400, y: 400 };
/** Far from CURSOR: outside the pulse, every blast, every arc, the drones and the magnet. */
const FAR: RunInput = { x: 1100, y: 600 };
/** Long enough that a test never runs into time-up. */
const LONG = { runSeconds: 100000 };
/** Stops the pulse, for tests of drones and timers. */
const NO_PULSE = { pulseInterval: 100000 };

function levelsWith(levels: Partial<Levels>): Levels {
  return { ...zeroLevels(), ...levels };
}

/** A crystal that survives anything a test throws at it. */
function tough(state: RunState, x: number, y: number, kind = DENSE): number {
  const slot = placeCrystal(state, kind, x, y);
  state.crystals[slot].hp = 1e9;
  state.crystals[slot].maxHp = 1e9;
  return slot;
}

function damageTaken(state: RunState, slot: number): number {
  return state.crystals[slot].maxHp - state.crystals[slot].hp;
}

function playToEnd(state: RunState, input: RunInput): void {
  let steps = 0;
  while (!state.ended) {
    step(state, DT, input);
    if (++steps > 1e6) throw new Error('run never ended');
  }
}

describe('Pulse Power, Quick Pulse, Wide Pulse and Overcharge', () => {
  it('Pulse Power 3 deals 4 damage per pulse', () => {
    const state = upgradedRun({ power: 3 });
    const slot = placeCrystal(state, DENSE, CURSOR.x, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.crystals[slot].hp).toBe(10);
  });

  it('Overcharge 2 multiplies that by 2.25', () => {
    const state = upgradedRun({ power: 3, overcharge: 2 });
    const slot = placeCrystal(state, DENSE, CURSOR.x, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.crystals[slot].hp).toBe(5);
  });

  it('Quick Pulse 3 fires every 0.2916 s', () => {
    const state = upgradedRun({ quick: 3 });
    const pulses = ofType(advance(state, 2.95, CURSOR), EventType.Pulse);
    // 2.95 / 0.2916 = 10.1
    expect(pulses.length).toBe(10);
  });

  it('Wide Pulse 2 reaches a crystal the base pulse misses', () => {
    // Common radius 16. Base reach 86 px; Wide Pulse 2 gives radius 86.8 and reach 102.8.
    const base = upgradedRun({});
    const missed = placeCrystal(base, COMMON, CURSOR.x + 100, CURSOR.y);
    advance(base, 0.45, CURSOR);
    expect(base.crystals[missed].hp).toBe(3);

    const wide = upgradedRun({ wide: 2 });
    const reached = placeCrystal(wide, COMMON, CURSOR.x + 100, CURSOR.y);
    const pulse = ofType(advance(wide, 0.45, CURSOR), EventType.Pulse)[0];
    expect(pulse.value).toBeCloseTo(86.8, 10);
    expect(wide.crystals[reached].hp).toBe(2);
  });
});

describe('crit: Critical Flaw and Fracture', () => {
  it('Critical Flaw 5 crits about 30% of hits, for double damage', () => {
    const state = upgradedRun({ flaw: 5 }, LONG);
    tough(state, CURSOR.x, CURSOR.y);
    // The checkpoint sits half a pulse past the 1,000th, clear of rounding in the timer.
    const hits = ofType(advance(state, 400.2, CURSOR), EventType.Hit);
    expect(hits.length).toBe(1000);
    const crits = hits.filter((h) => h.crit);
    expect(crits.length / hits.length).toBeGreaterThan(0.26);
    expect(crits.length / hits.length).toBeLessThan(0.34);
    expect(crits.every((h) => h.value === 2)).toBe(true);
    expect(hits.filter((h) => !h.crit).every((h) => h.value === 1)).toBe(true);
  });

  it('rolls crit per crystal, not per pulse', () => {
    const state = upgradedRun({ flaw: 5 }, LONG);
    tough(state, CURSOR.x - 30, CURSOR.y);
    tough(state, CURSOR.x + 30, CURSOR.y);
    let mixed = 0;
    for (let pulse = 0; pulse < 200; pulse++) {
      const hits = ofType(advance(state, 0.4, CURSOR), EventType.Hit);
      if (hits.length === 2 && hits[0].crit !== hits[1].crit) mixed++;
    }
    expect(mixed).toBeGreaterThan(40);
  });

  it('Fracture 2 raises the crit multiplier to x3', () => {
    const state = upgradedRun({ power: 1, fracture: 2 }, { critChance: 1 });
    const slot = tough(state, CURSOR.x, CURSOR.y);
    const hit = ofType(advance(state, 0.45, CURSOR), EventType.Hit)[0];
    expect(hit).toMatchObject({ value: 6, crit: true });
    expect(damageTaken(state, slot)).toBe(6);
  });
});

describe('Chain Lightning', () => {
  /** Dense radius 24, Common radius 16. Distances are from the cursor. */
  function chainField(state: RunState) {
    return {
      // Under the pulse, so the pulse connects.
      under: placeCrystal(state, DENSE, CURSOR.x, CURSOR.y),
      // Outside the pulse (reach 94) and inside arc range (320 to the crystal's edge).
      near: placeCrystal(state, DENSE, CURSOR.x + 150, CURSOR.y),
      middle: placeCrystal(state, DENSE, CURSOR.x, CURSOR.y + 250),
      far: placeCrystal(state, DENSE, CURSOR.x - 300, CURSOR.y),
      // 321 px from the cursor to its edge: just out of range.
      outside: placeCrystal(state, COMMON, CURSOR.x, CURSOR.y - 337),
    };
  }

  it('sends one arc per level to the nearest crystals outside the pulse, for 50% damage', () => {
    const state = upgradedRun({ power: 3, chain: 2 });
    const field = chainField(state);
    const events = advance(state, 0.45, CURSOR);
    const arcs = ofType(events, EventType.Arc);
    expect(arcs.map((a) => a.slot)).toEqual([field.near, field.middle]);
    expect(arcs.every((a) => a.value === 2 && !a.crit)).toBe(true);
    expect(state.crystals[field.under].hp).toBe(10);
    expect(state.crystals[field.near].hp).toBe(12);
    expect(state.crystals[field.middle].hp).toBe(12);
    expect(state.crystals[field.far].hp).toBe(14);
    expect(state.crystals[field.outside].hp).toBe(3);
  });

  it('reaches at most 320 px from the cursor and never strikes a crystal twice', () => {
    const state = upgradedRun({ power: 3, chain: 5 });
    const field = chainField(state);
    const arcs = ofType(advance(state, 0.45, CURSOR), EventType.Arc);
    // Five arcs are owed, but only three crystals are in range and not under the pulse.
    expect(arcs.map((a) => a.slot)).toEqual([field.near, field.middle, field.far]);
    expect(state.crystals[field.under].hp).toBe(10);
    expect(state.crystals[field.outside].hp).toBe(3);
  });

  it('includes a crystal whose edge is exactly 320 px away', () => {
    const state = upgradedRun({ chain: 1 });
    placeCrystal(state, DENSE, CURSOR.x, CURSOR.y);
    const edge = placeCrystal(state, COMMON, CURSOR.x, CURSOR.y - 336);
    const arcs = ofType(advance(state, 0.45, CURSOR), EventType.Arc);
    expect(arcs.map((a) => a.slot)).toEqual([edge]);
  });

  it('sends no arc when the pulse hits nothing', () => {
    const state = upgradedRun({ chain: 5 });
    const slot = placeCrystal(state, DENSE, CURSOR.x + 150, CURSOR.y);
    const events = advance(state, 2, CURSOR);
    expect(ofType(events, EventType.Arc).length).toBe(0);
    expect(state.crystals[slot].hp).toBe(14);
  });

  it('rolls crit for each arc', () => {
    const state = upgradedRun({ power: 3, chain: 1 }, { critChance: 1 });
    tough(state, CURSOR.x, CURSOR.y);
    const target = tough(state, CURSOR.x + 150, CURSOR.y);
    const arc = ofType(advance(state, 0.45, CURSOR), EventType.Arc)[0];
    // 50% of 4, doubled by the crit.
    expect(arc).toMatchObject({ slot: target, value: 4, crit: true });
    expect(damageTaken(state, target)).toBe(4);
  });

  it('can shatter its target, which then joins the combo', () => {
    // Pulse damage 6, so the arc deals 3: the full HP of a Common.
    const state = upgradedRun({ power: 5, chain: 1 });
    tough(state, CURSOR.x, CURSOR.y);
    const target = placeCrystal(state, COMMON, CURSOR.x + 150, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.crystals[target].active).toBe(false);
    expect(state.shattered).toBe(1);
    expect(state.combo).toBe(1);
  });
});

describe('Shockwave', () => {
  it('deals 10% of the shattered crystal max HP per level to crystals within 110 px', () => {
    // Pulse damage 14 shatters the Dense under the cursor in one pulse.
    const state = upgradedRun({ shock: 2 }, { pulseDamage: 14 });
    placeCrystal(state, DENSE, CURSOR.x, CURSOR.y);
    // Dense radius 24: the Shockwave reaches 134 px between centres, the pulse only 94.
    const inside = placeCrystal(state, DENSE, CURSOR.x + 134, CURSOR.y);
    const outside = placeCrystal(state, DENSE, CURSOR.x, CURSOR.y + 135);
    const events = advance(state, 0.45, CURSOR);

    const shocks = ofType(events, EventType.Shock);
    expect(shocks.length).toBe(1);
    expect(shocks[0]).toMatchObject({ x: CURSOR.x, y: CURSOR.y, value: 110 });
    // 20% of 14.
    expect(state.crystals[inside].hp).toBeCloseTo(11.2, 10);
    expect(state.crystals[outside].hp).toBe(14);
  });

  it('does nothing without the upgrade', () => {
    const state = upgradedRun({}, { pulseDamage: 14 });
    placeCrystal(state, DENSE, CURSOR.x, CURSOR.y);
    const neighbour = placeCrystal(state, DENSE, CURSOR.x + 130, CURSOR.y);
    const events = advance(state, 0.45, CURSOR);
    expect(ofType(events, EventType.Shock).length).toBe(0);
    expect(state.crystals[neighbour].hp).toBe(14);
  });

  it('never crits, and can shatter a neighbour, which sends its own Shockwave', () => {
    const state = upgradedRun({ shock: 3 }, { pulseDamage: 14, critChance: 1 });
    placeCrystal(state, DENSE, CURSOR.x, CURSOR.y);
    // 30% of 14 is 4.2 damage: enough for a Common (3 HP).
    const weak = placeCrystal(state, COMMON, CURSOR.x + 120, CURSOR.y);
    // Out of the first Shockwave, inside the Common's: it takes 30% of 3.
    const beyond = placeCrystal(state, DENSE, CURSOR.x + 250, CURSOR.y);
    const events = advance(state, 0.45, CURSOR);

    expect(state.crystals[weak].active).toBe(false);
    expect(state.shattered).toBe(2);
    expect(ofType(events, EventType.Shock).length).toBe(2);
    expect(state.crystals[beyond].hp).toBeCloseTo(13.1, 10);
    const shockHits = ofType(events, EventType.Hit).filter((h) => h.slot !== 0);
    expect(shockHits.length).toBe(2);
    expect(shockHits.every((h) => !h.crit)).toBe(true);
  });
});

describe('Volatile Seeds', () => {
  it('adds 50% blast damage per level', () => {
    // Blast = 3 x pulse damage 6 x (1 + 0.5 x 2) = 36.
    const state = upgradedRun({ seeds: 2 }, { pulseDamage: 6 });
    placeCrystal(state, VOLATILE, CURSOR.x, CURSOR.y);
    const victim = placeCrystal(state, AMETHYST, CURSOR.x + 140, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.crystals[victim].hp).toBe(24);
  });

  it('spawns more Volatiles', () => {
    const share = (levels: Partial<Levels>) => {
      let volatiles = 0;
      let total = 0;
      for (let seed = 1; seed <= 150; seed++) {
        const run = createRun(seed, deriveStats(levelsWith(levels)));
        for (const c of run.crystals) {
          if (!c.active) continue;
          total++;
          if (c.kind === VOLATILE) volatiles++;
        }
      }
      return volatiles / total;
    };
    // Weights: 10 of 100 at the base, 40 of 130 with Volatile Seeds 3.
    expect(share({})).toBeCloseTo(0.1, 1);
    expect(share({ seeds: 3 })).toBeGreaterThan(0.26);
    expect(share({ seeds: 3 })).toBeLessThan(0.35);
  });
});

describe('Giant Pulse', () => {
  it('makes every 5th pulse giant at level 1: x1.5 radius and x2 damage', () => {
    const state = upgradedRun({ giant: 1 }, LONG);
    const under = tough(state, CURSOR.x, CURSOR.y);
    // 115 px away: past the base reach of 86, inside the giant reach of 121.
    const rim = tough(state, CURSOR.x + 115, CURSOR.y, COMMON);
    const pulses = ofType(advance(state, 4.05, CURSOR), EventType.Pulse);
    expect(pulses.map((p) => p.crit)).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      true,
    ]);
    expect(pulses.map((p) => p.value)).toEqual([70, 70, 70, 70, 105, 70, 70, 70, 70, 105]);
    // Eight normal pulses at 1 and two giant ones at 2.
    expect(damageTaken(state, under)).toBe(12);
    // Only the two giant pulses reach the rim crystal.
    expect(damageTaken(state, rim)).toBe(4);
  });

  it('makes every 4th pulse giant at level 2 and every 3rd at level 3', () => {
    for (const [level, every] of [
      [2, 4],
      [3, 3],
    ]) {
      const state = upgradedRun({ giant: level }, LONG);
      const pulses = ofType(advance(state, 4.85, CURSOR), EventType.Pulse);
      expect(pulses.length).toBe(12);
      pulses.forEach((p, i) => {
        expect(p.crit, `level ${level}, pulse ${i + 1}`).toBe((i + 1) % every === 0);
      });
    }
  });

  it('gives its arcs 50% of the giant damage', () => {
    const state = upgradedRun({ power: 3, giant: 1, chain: 1 }, LONG);
    tough(state, CURSOR.x, CURSOR.y);
    tough(state, CURSOR.x + 200, CURSOR.y);
    const arcs = ofType(advance(state, 2.05, CURSOR), EventType.Arc);
    expect(arcs.map((a) => a.value)).toEqual([2, 2, 2, 2, 4]);
  });
});

describe('Gilded crystals and Gilded Veins', () => {
  it('has the spec numbers', () => {
    const state = upgradedRun({});
    const slot = placeCrystal(state, GILDED, CURSOR.x, CURSOR.y);
    expect(state.crystals[slot]).toMatchObject({ hp: 10, maxHp: 10, radius: 20 });
  });

  it('makes a spawn Gilded on the Gilded Veins chance', () => {
    let gilded = 0;
    let total = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const run = createRun(seed, deriveStats(levelsWith({ gilded: 5, dense: 8 })));
      for (const c of run.crystals) {
        if (!c.active) continue;
        total++;
        if (c.kind === GILDED) gilded++;
      }
    }
    expect(total).toBeGreaterThan(5000);
    // 7.5% at level 5.
    expect(gilded / total).toBeGreaterThan(0.06);
    expect(gilded / total).toBeLessThan(0.09);
  });

  it('never spawns a Gilded crystal without the upgrade', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const run = createRun(seed);
      expect(run.crystals.some((c) => c.active && c.kind === GILDED)).toBe(false);
    }
  });

  it('makes every spawn Gilded at a chance of 1', () => {
    const state = upgradedRun({}, { gildedChance: 1, spawnRate: 3, ...NO_PULSE });
    advance(state, 2, FAR);
    const live = state.crystals.filter((c) => c.active);
    expect(live.length).toBeGreaterThan(5);
    expect(live.every((c) => c.kind === GILDED)).toBe(true);
  });

  it('vanishes after 4 s with no drop', () => {
    const state = upgradedRun({}, NO_PULSE);
    const slot = placeCrystal(state, GILDED, CURSOR.x, CURSOR.y);
    advance(state, 3.9, CURSOR);
    expect(state.crystals[slot].active).toBe(true);
    const events = advance(state, 0.2, CURSOR);
    expect(state.crystals[slot].active).toBe(false);
    expect(state.crystalCount).toBe(0);
    const expired = ofType(events, EventType.Expire);
    expect(expired.length).toBe(1);
    expect(expired[0]).toMatchObject({ slot, kind: GILDED, x: CURSOR.x, y: CURSOR.y });
    expect(ofType(events, EventType.Shatter).length).toBe(0);
    expect(state.shattered).toBe(0);
    expect(state.combo).toBe(0);
    expect(state.pieceCount).toBe(0);
    advance(state, 1, CURSOR);
    expect(state.shards).toBe(0);
  });

  it('drops 30 shards in 5 pieces when shattered in time', () => {
    const state = upgradedRun({}, { pulseDamage: 10 });
    placeCrystal(state, GILDED, FAR.x, FAR.y);
    const shatter = ofType(advance(state, 0.45, FAR), EventType.Shatter)[0];
    expect(shatter.value).toBeCloseTo(31.5, 10);
    expect(state.pieceCount).toBe(5);
  });

  it('leaves other kinds on the field for good', () => {
    const state = upgradedRun({}, NO_PULSE);
    const slot = placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    advance(state, 30, CURSOR);
    expect(state.crystals[slot].active).toBe(true);
  });
});

describe('Overtime', () => {
  function shatterGilded(state: RunState, count: number) {
    for (let i = 0; i < count; i++) {
      placeCrystal(state, GILDED, CURSOR.x - 40 + i * 20, CURSOR.y);
    }
    return advance(state, 0.45, CURSOR);
  }

  it('adds 1 s per Gilded shatter, up to 3 s per level per run', () => {
    const state = upgradedRun({ overtime: 1 }, { pulseDamage: 10 });
    const events = shatterGilded(state, 5);
    expect(state.shattered).toBe(5);
    const added = ofType(events, EventType.Overtime);
    expect(added.map((e) => e.value)).toEqual([1, 1, 1]);
    expect(state.overtimeAdded).toBe(3);
    expect(state.timeLeft + state.elapsed).toBeCloseTo(48, 6);

    playToEnd(state, FAR);
    expect(state.elapsed).toBeCloseTo(48, 6);
  });

  it('allows 6 s at level 2', () => {
    const state = upgradedRun({ overtime: 2 }, { pulseDamage: 10 });
    shatterGilded(state, 5);
    expect(state.overtimeAdded).toBe(5);
    shatterGilded(state, 5);
    expect(state.overtimeAdded).toBe(6);
    expect(state.timeLeft + state.elapsed).toBeCloseTo(51, 6);
  });

  it('adds nothing without the upgrade, or for other kinds', () => {
    const plain = upgradedRun({}, { pulseDamage: 10 });
    expect(ofType(shatterGilded(plain, 3), EventType.Overtime).length).toBe(0);
    expect(plain.timeLeft + plain.elapsed).toBeCloseTo(45, 6);

    const state = upgradedRun({ overtime: 3 }, { pulseDamage: 10 });
    placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.shattered).toBe(1);
    expect(state.overtimeAdded).toBe(0);
  });

  it('keeps a run alive when the shatter lands on the last step', () => {
    const state = upgradedRun({ overtime: 1 }, { pulseDamage: 10, pulseInterval: 0.5 });
    // Stop just short of time-up, then let the next pulse shatter a Gilded crystal.
    while (state.timeLeft > 0.26) step(state, DT, CURSOR);
    placeCrystal(state, GILDED, CURSOR.x, CURSOR.y);
    advance(state, 0.6, CURSOR);
    expect(state.overtimeAdded).toBe(1);
    expect(state.ended).toBe(false);
    playToEnd(state, FAR);
    expect(state.elapsed).toBeCloseTo(46, 6);
  });
});

describe('Drones', () => {
  it('hits the crystal nearest the cursor every 0.8 s for 50% of pulse damage', () => {
    const state = upgradedRun({ power: 3, drones: 1 }, NO_PULSE);
    // 200 px away: no pulse would reach it, the drone does.
    const slot = placeCrystal(state, DENSE, CURSOR.x + 200, CURSOR.y);
    advance(state, 0.75, CURSOR);
    expect(state.crystals[slot].hp).toBe(14);
    const first = ofType(advance(state, 0.1, CURSOR), EventType.DroneHit);
    expect(first.length).toBe(1);
    expect(first[0]).toMatchObject({ slot, value: 2, crit: false, count: 0 });
    expect(state.crystals[slot].hp).toBe(12);
    advance(state, 0.8, CURSOR);
    expect(state.crystals[slot].hp).toBe(10);
  });

  it('adds one hit per interval for each drone, and the drones take turns', () => {
    const state = upgradedRun({ drones: 4 }, { ...NO_PULSE, ...LONG });
    const slot = tough(state, CURSOR.x + 200, CURSOR.y);
    const hits = ofType(advance(state, 8.05, CURSOR), EventType.DroneHit);
    // Four drones x ten intervals.
    expect(hits.length).toBe(40);
    expect(hits.slice(0, 8).map((h) => h.count)).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    expect(damageTaken(state, slot)).toBe(20);
  });

  it('picks the nearest crystal and ignores one more than 260 px away', () => {
    const state = upgradedRun({ power: 1, drones: 1 }, NO_PULSE);
    const nearer = placeCrystal(state, DENSE, CURSOR.x + 150, CURSOR.y);
    const further = placeCrystal(state, DENSE, CURSOR.x - 220, CURSOR.y);
    // Common radius 16: 277 px away leaves 261 px to its edge.
    const outOfRange = placeCrystal(state, COMMON, CURSOR.x, CURSOR.y - 277);
    advance(state, 0.85, CURSOR);
    expect(state.crystals[nearer].hp).toBe(13);
    expect(state.crystals[further].hp).toBe(14);
    expect(state.crystals[outOfRange].hp).toBe(3);

    const alone = upgradedRun({ power: 1, drones: 1 }, NO_PULSE);
    const lonely = placeCrystal(alone, COMMON, CURSOR.x, CURSOR.y - 277);
    const events = advance(alone, 5, CURSOR);
    expect(ofType(events, EventType.DroneHit).length).toBe(0);
    expect(alone.crystals[lonely].hp).toBe(3);
  });

  it('rolls its own crit', () => {
    const state = upgradedRun({ power: 3, drones: 1 }, { ...NO_PULSE, critChance: 1 });
    const slot = tough(state, CURSOR.x + 200, CURSOR.y);
    const hit = ofType(advance(state, 0.85, CURSOR), EventType.DroneHit)[0];
    expect(hit).toMatchObject({ value: 4, crit: true });
    expect(damageTaken(state, slot)).toBe(4);
  });

  it('can shatter a crystal', () => {
    // Pulse damage 6, so a drone hit deals 3: the full HP of a Common.
    const state = upgradedRun({ power: 5, drones: 1 }, NO_PULSE);
    placeCrystal(state, COMMON, CURSOR.x + 200, CURSOR.y);
    const events = advance(state, 0.85, CURSOR);
    expect(ofType(events, EventType.Shatter).length).toBe(1);
    expect(state.shattered).toBe(1);
  });

  it('does nothing without the upgrade', () => {
    const state = upgradedRun({}, NO_PULSE);
    const slot = placeCrystal(state, COMMON, CURSOR.x + 100, CURSOR.y);
    const events = advance(state, 5, CURSOR);
    expect(ofType(events, EventType.DroneHit).length).toBe(0);
    expect(state.crystals[slot].hp).toBe(3);
  });
});

describe('Deep Veins kinds', () => {
  function kindShares(levels: Partial<Levels>): Map<number, number> {
    const counts = new Map<number, number>();
    let total = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const run = createRun(seed, deriveStats(levelsWith(levels)));
      for (const c of run.crystals) {
        if (!c.active) continue;
        total++;
        counts.set(c.kind, (counts.get(c.kind) ?? 0) + 1);
      }
    }
    for (const [kind, n] of counts) counts.set(kind, n / total);
    return counts;
  }

  it('have the spec numbers', () => {
    const state = upgradedRun({});
    const amethyst = state.crystals[placeCrystal(state, AMETHYST, 200, 200)];
    const ruby = state.crystals[placeCrystal(state, RUBY, 400, 200)];
    const prism = state.crystals[placeCrystal(state, PRISM, 600, 200)];
    expect(amethyst).toMatchObject({ hp: 60, radius: 30 });
    expect(ruby).toMatchObject({ hp: 400, radius: 36 });
    expect(prism).toMatchObject({ hp: 2500, radius: 44 });
  });

  it('never spawn without Deep Veins', () => {
    const shares = kindShares({});
    expect(shares.has(AMETHYST)).toBe(false);
    expect(shares.has(RUBY)).toBe(false);
    expect(shares.has(PRISM)).toBe(false);
  });

  it('spawn one more kind per level, by weight', () => {
    const one = kindShares({ deep: 1 });
    // Weights 70, 20, 10 and 14: Amethyst is 14 of 114.
    expect(one.get(AMETHYST)).toBeCloseTo(14 / 114, 1);
    expect(one.has(RUBY)).toBe(false);
    expect(one.has(PRISM)).toBe(false);

    const two = kindShares({ deep: 2 });
    expect(two.get(RUBY)).toBeCloseTo(10 / 124, 1);
    expect(two.has(PRISM)).toBe(false);

    const three = kindShares({ deep: 3 });
    expect(three.get(AMETHYST)).toBeCloseTo(14 / 131, 1);
    expect(three.get(RUBY)).toBeCloseTo(10 / 131, 1);
    expect(three.get(PRISM)).toBeGreaterThan(0.03);
    expect(three.get(PRISM)).toBeLessThan(0.08);
  });

  it('drop their shard values: 30, 240 and 1,800', () => {
    for (const [kind, shards, pieces] of [
      [AMETHYST, 30, 5],
      [RUBY, 240, 6],
      [PRISM, 1800, 6],
    ]) {
      const state = upgradedRun({}, { pulseDamage: 2500 });
      placeCrystal(state, kind, FAR.x, FAR.y);
      const shatter = ofType(advance(state, 0.45, FAR), EventType.Shatter)[0];
      expect(shatter.value).toBeCloseTo(shards * 1.05, 8);
      expect(state.pieceCount).toBe(pieces);
    }
  });
});

describe('Shard Value and Rich Veins', () => {
  it('Shard Value 5 doubles a drop', () => {
    const state = upgradedRun({ value: 5 }, { pulseDamage: 14 });
    placeCrystal(state, DENSE, FAR.x, FAR.y);
    const shatter = ofType(advance(state, 0.45, FAR), EventType.Shatter)[0];
    // 4 shards x 2 x combo 1.05.
    expect(shatter.value).toBeCloseTo(8.4, 10);
  });

  it('Rich Veins multiplies on top: x1.4 per level', () => {
    const state = upgradedRun({ value: 5, rich: 2 }, { pulseDamage: 14 });
    placeCrystal(state, DENSE, FAR.x, FAR.y);
    const shatter = ofType(advance(state, 0.45, FAR), EventType.Shatter)[0];
    expect(shatter.value).toBeCloseTo(4 * 2 * 1.96 * 1.05, 10);
  });

  it('does not change how many pieces a kind breaks into', () => {
    const state = upgradedRun({ value: 10, rich: 5 }, { pulseDamage: 14 });
    placeCrystal(state, DENSE, FAR.x, FAR.y);
    advance(state, 0.45, FAR);
    expect(state.pieceCount).toBe(3);
  });

  it('reaches the bank through collection', () => {
    const state = upgradedRun({ value: 5 }, { pulseDamage: 3 });
    placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    advance(state, 2, CURSOR);
    expect(state.shards).toBeCloseTo(2.1, 10);
  });
});

describe('Momentum', () => {
  it('adds 0.3 s to the combo window per level', () => {
    const state = upgradedRun({ momentum: 2 }, { pulseDamage: 3 });
    placeCrystal(state, COMMON, CURSOR.x, CURSOR.y);
    advance(state, 0.45, CURSOR);
    expect(state.combo).toBe(1);
    // The window is 2.1 s. The shatter was at 0.4 s, so the combo lasts until 2.5 s.
    advance(state, 2.0, CURSOR);
    expect(state.combo).toBe(1);
    advance(state, 0.1, CURSOR);
    expect(state.combo).toBe(0);
  });

  it('adds 0.5 to the combo cap per level', () => {
    const base = upgradedRun({});
    base.combo = 60;
    expect(comboMultiplier(base)).toBe(2);

    const state = upgradedRun({ momentum: 2 });
    state.combo = 30;
    expect(comboMultiplier(state)).toBe(2.5);
    state.combo = 60;
    expect(comboMultiplier(state)).toBe(3);
  });

  it('pays a drop at the raised cap', () => {
    const state = upgradedRun({ momentum: 5 }, { pulseDamage: 14 });
    state.combo = 100;
    placeCrystal(state, DENSE, FAR.x, FAR.y);
    const shatter = ofType(advance(state, 0.45, FAR), EventType.Shatter)[0];
    expect(shatter.value).toBeCloseTo(4 * 4.5, 10);
  });
});

describe('Extra Time', () => {
  it('adds 5 s to the run per level', () => {
    const state = createRun(1, deriveStats(levelsWith({ time: 2 })));
    expect(state.timeLeft).toBe(55);
    playToEnd(state, CURSOR);
    expect(state.elapsed).toBeCloseTo(55, 6);
  });
});

describe('Dense Field', () => {
  it('adds 5 to the field cap per level', () => {
    for (let seed = 1; seed <= 10; seed++) {
      expect(createRun(seed, deriveStats(levelsWith({ dense: 2 }))).crystalCount).toBe(22);
    }
    expect(createRun(1, deriveStats(levelsWith({ dense: 8 }))).crystalCount).toBe(52);
  });

  it('multiplies the spawn rate by 1.08 per level', () => {
    // Spawn rate 3 x 1.1664 = 3.4992, doubled while the field is below half its cap of 22.
    const state = upgradedRun({ dense: 2 }, { spawnRate: 3.4992, ...NO_PULSE });
    expect(deriveStats(levelsWith({ dense: 2 })).spawnRate).toBeCloseTo(3.4992, 10);
    // 1.5 s x 6.9984 = 10.5 spawns owed, well clear of a spawn instant. At 1 s it would
    // be 6.998: one rounding error away from a seventh spawn.
    advance(state, 1.5, FAR);
    expect(state.crystalCount).toBe(10);
  });

  it('refills to the raised cap and never past it', () => {
    const state = upgradedRun({ dense: 2 }, { spawnRate: 3.4992, ...NO_PULSE });
    advance(state, 20, FAR);
    expect(state.crystalCount).toBe(22);
  });
});

describe('Magnet', () => {
  it('adds 40% of the base magnet radius per level', () => {
    // 200 px away: outside the base 120 px, inside the 216 px of Magnet 2.
    const base = upgradedRun({}, NO_PULSE);
    addPiece(base, CURSOR.x + 200, CURSOR.y, 5);
    advance(base, 2, CURSOR);
    expect(base.shards).toBe(0);

    const state = upgradedRun({ magnet: 2 }, NO_PULSE);
    addPiece(state, CURSOR.x + 200, CURSOR.y, 5);
    advance(state, 2, CURSOR);
    expect(state.shards).toBe(5);
    expect(state.pieceCount).toBe(0);
  });
});

describe('a fully upgraded run', () => {
  it('plays to the end and stays deterministic', () => {
    const levels = levelsWith({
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
    });
    const play = () => {
      const state = createRun(77, deriveStats(levels));
      const input: RunInput = { x: 0, y: 0 };
      let i = 0;
      let events = 0;
      while (!state.ended) {
        input.x = 640 + Math.sin(i * 0.013) * 520;
        input.y = 400 + Math.sin(i * 0.031 + 1) * 260;
        events += step(state, DT, input).count;
        i++;
      }
      return { state, events };
    };
    const a = play();
    const b = play();
    expect(a.state.shattered).toBeGreaterThan(500);
    expect(a.state.shards).toBeGreaterThan(100000);
    expect(a.state.crystalCount).toBeLessThanOrEqual(52);
    expect(b.state.shards).toBe(a.state.shards);
    expect(b.state.shattered).toBe(a.state.shattered);
    expect(b.events).toBe(a.events);
    expect(b.state.rng.s).toBe(a.state.rng.s);
  });
});
