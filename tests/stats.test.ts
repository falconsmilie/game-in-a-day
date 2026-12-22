import { describe, expect, it } from 'vitest';
import { CRYSTAL_KINDS, kindIndex } from '../src/rules/crystals';
import { baseStats, deriveStats } from '../src/rules/stats';
import { type Levels, UPGRADES, zeroLevels } from '../src/rules/upgrades';

function statsFor(overrides: Partial<Levels>) {
  return deriveStats({ ...zeroLevels(), ...overrides });
}

function maxLevels(): Levels {
  const levels = zeroLevels();
  for (const def of UPGRADES) levels[def.id] = def.maxLevel;
  return levels;
}

const weightOf = (stats: { spawnWeights: number[] }, id: string) =>
  stats.spawnWeights[kindIndex(id)];

describe('base stats', () => {
  it('are the spec starting values', () => {
    const stats = baseStats();
    expect(stats).toMatchObject({
      runSeconds: 45,
      pulseInterval: 0.4,
      pulseDamage: 1,
      pulseRadius: 70,
      critChance: 0,
      critMult: 2,
      giantEvery: 0,
      chainArcs: 0,
      shockDamage: 0,
      blastMult: 1,
      drones: 0,
      fieldCap: 12,
      spawnRate: 3,
      gildedChance: 0,
      overtimeMax: 0,
      magnetRadius: 120,
      comboWindow: 1.5,
      comboMaxMult: 2,
      shardValueMult: 1,
      hasCore: false,
    });
    expect(stats.spawnWeights.length).toBe(CRYSTAL_KINDS.length);
    expect(weightOf(stats, 'common')).toBe(70);
    expect(weightOf(stats, 'dense')).toBe(20);
    expect(weightOf(stats, 'volatile')).toBe(10);
  });

  it('are the same as deriving from zero levels', () => {
    expect(baseStats()).toEqual(deriveStats(zeroLevels()));
  });
});

describe('Force', () => {
  it('Pulse Power adds 1 pulse damage per level', () => {
    expect(statsFor({ power: 1 }).pulseDamage).toBe(2);
    expect(statsFor({ power: 10 }).pulseDamage).toBe(11);
  });

  it('Quick Pulse multiplies the pulse interval by 0.9 per level', () => {
    expect(statsFor({ quick: 1 }).pulseInterval).toBeCloseTo(0.36, 10);
    expect(statsFor({ quick: 8 }).pulseInterval).toBeCloseTo(0.4 * 0.9 ** 8, 10);
  });

  it('Critical Flaw adds 6% crit chance per level', () => {
    expect(statsFor({ flaw: 1 }).critChance).toBeCloseTo(0.06, 10);
    expect(statsFor({ flaw: 5 }).critChance).toBeCloseTo(0.3, 10);
  });

  it('Fracture adds 0.5 to the crit multiplier per level', () => {
    expect(statsFor({ fracture: 1 }).critMult).toBe(2.5);
    expect(statsFor({ fracture: 5 }).critMult).toBe(4.5);
  });

  it('Overcharge multiplies pulse damage by 1.5 per level', () => {
    expect(statsFor({ overcharge: 1 }).pulseDamage).toBe(1.5);
    expect(statsFor({ overcharge: 2 }).pulseDamage).toBe(2.25);
  });

  it('pulse damage is (1 + power) x 1.5 ^ overcharge', () => {
    expect(statsFor({ power: 6, overcharge: 2 }).pulseDamage).toBeCloseTo(7 * 2.25, 10);
    expect(statsFor({ power: 10, overcharge: 5 }).pulseDamage).toBeCloseTo(11 * 1.5 ** 5, 10);
  });
});

describe('Reach', () => {
  it('Wide Pulse adds 12% of the base pulse radius per level', () => {
    expect(statsFor({ wide: 1 }).pulseRadius).toBeCloseTo(78.4, 10);
    expect(statsFor({ wide: 8 }).pulseRadius).toBeCloseTo(70 * 1.96, 10);
  });

  it('Chain Lightning adds one arc per level', () => {
    expect(statsFor({ chain: 1 }).chainArcs).toBe(1);
    expect(statsFor({ chain: 5 }).chainArcs).toBe(5);
  });

  it('Shockwave adds 10% of max HP per level', () => {
    expect(statsFor({ shock: 1 }).shockDamage).toBeCloseTo(0.1, 10);
    expect(statsFor({ shock: 5 }).shockDamage).toBeCloseTo(0.5, 10);
  });

  it('Volatile Seeds adds 100% Volatile spawn weight and 50% blast damage per level', () => {
    const one = statsFor({ seeds: 1 });
    expect(weightOf(one, 'volatile')).toBe(20);
    expect(one.blastMult).toBe(1.5);
    const three = statsFor({ seeds: 3 });
    expect(weightOf(three, 'volatile')).toBe(40);
    expect(three.blastMult).toBe(2.5);
    // Other kinds keep their weight.
    expect(weightOf(three, 'common')).toBe(70);
    expect(weightOf(three, 'dense')).toBe(20);
  });

  it('Giant Pulse makes every 5th, 4th, then 3rd pulse giant', () => {
    expect(statsFor({ giant: 1 }).giantEvery).toBe(5);
    expect(statsFor({ giant: 2 }).giantEvery).toBe(4);
    expect(statsFor({ giant: 3 }).giantEvery).toBe(3);
  });
});

describe('Fortune', () => {
  it('Shard Value adds 20% per level', () => {
    expect(statsFor({ value: 1 }).shardValueMult).toBeCloseTo(1.2, 10);
    expect(statsFor({ value: 10 }).shardValueMult).toBeCloseTo(3, 10);
  });

  it('Magnet adds 40% of the base magnet radius per level', () => {
    expect(statsFor({ magnet: 1 }).magnetRadius).toBeCloseTo(168, 10);
    expect(statsFor({ magnet: 5 }).magnetRadius).toBeCloseTo(360, 10);
  });

  it('Gilded Veins makes 1.5% of spawns Gilded per level', () => {
    expect(statsFor({ gilded: 1 }).gildedChance).toBeCloseTo(0.015, 10);
    expect(statsFor({ gilded: 5 }).gildedChance).toBeCloseTo(0.075, 10);
    // Gilded is never picked by weight, whatever the level.
    expect(weightOf(statsFor({ gilded: 5 }), 'gilded')).toBe(0);
  });

  it('Momentum adds 0.3 s to the combo window and 0.5 to the combo cap per level', () => {
    const one = statsFor({ momentum: 1 });
    expect(one.comboWindow).toBeCloseTo(1.8, 10);
    expect(one.comboMaxMult).toBe(2.5);
    const five = statsFor({ momentum: 5 });
    expect(five.comboWindow).toBeCloseTo(3, 10);
    expect(five.comboMaxMult).toBe(4.5);
  });

  it('Rich Veins multiplies shard value by 1.4 per level', () => {
    expect(statsFor({ rich: 1 }).shardValueMult).toBeCloseTo(1.4, 10);
    expect(statsFor({ rich: 5 }).shardValueMult).toBeCloseTo(1.4 ** 5, 10);
  });

  it('shard value is (1 + 0.2 x value) x 1.4 ^ rich', () => {
    expect(statsFor({ value: 6, rich: 2 }).shardValueMult).toBeCloseTo(2.2 * 1.96, 10);
  });
});

describe('Time', () => {
  it('Extra Time adds 5 s per level', () => {
    expect(statsFor({ time: 1 }).runSeconds).toBe(50);
    expect(statsFor({ time: 6 }).runSeconds).toBe(75);
  });

  it('Dense Field adds 5 to the field cap and multiplies the spawn rate by 1.08 per level', () => {
    const one = statsFor({ dense: 1 });
    expect(one.fieldCap).toBe(17);
    expect(one.spawnRate).toBeCloseTo(3.24, 10);
    const eight = statsFor({ dense: 8 });
    expect(eight.fieldCap).toBe(52);
    expect(eight.spawnRate).toBeCloseTo(3 * 1.08 ** 8, 10);
  });

  it('Drones adds one drone per level', () => {
    expect(statsFor({ drones: 1 }).drones).toBe(1);
    expect(statsFor({ drones: 4 }).drones).toBe(4);
  });

  it('Deep Veins unlocks Amethyst, then Ruby, then Prism', () => {
    const deep = (level: number) => {
      const stats = statsFor({ deep: level });
      return ['amethyst', 'ruby', 'prism'].map((id) => weightOf(stats, id));
    };
    expect(deep(0)).toEqual([0, 0, 0]);
    expect(deep(1)).toEqual([14, 0, 0]);
    expect(deep(2)).toEqual([14, 10, 0]);
    expect(deep(3)).toEqual([14, 10, 7]);
  });

  it('Overtime allows 3 s of added time per level', () => {
    expect(statsFor({ overtime: 1 }).overtimeMax).toBe(3);
    expect(statsFor({ overtime: 3 }).overtimeMax).toBe(9);
  });
});

describe('Capstone', () => {
  it('Core Breaker puts the Core in the run', () => {
    expect(statsFor({ core: 1 }).hasCore).toBe(true);
  });
});

describe('every upgrade', () => {
  it('changes at least one stat with its first level', () => {
    const base = JSON.stringify(baseStats());
    for (const def of UPGRADES) {
      expect(JSON.stringify(statsFor({ [def.id]: 1 })), def.id).not.toBe(base);
    }
  });

  it('changes the stats again with every further level', () => {
    for (const def of UPGRADES) {
      for (let level = 1; level < def.maxLevel; level++) {
        expect(
          JSON.stringify(statsFor({ [def.id]: level + 1 })),
          `${def.id} ${level + 1}`,
        ).not.toBe(JSON.stringify(statsFor({ [def.id]: level })));
      }
    }
  });

  it('keeps the field cap within the crystal slots at max level', () => {
    const stats = deriveStats(maxLevels());
    expect(stats.fieldCap).toBe(52);
    expect(stats.pulseInterval).toBeGreaterThan(0.1);
    expect(stats.critChance).toBeLessThanOrEqual(1);
  });
});
