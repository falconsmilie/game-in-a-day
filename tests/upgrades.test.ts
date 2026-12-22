import { describe, expect, it } from 'vitest';
import { balance } from '../src/rules/balance';
import {
  affordableCount,
  canBuy,
  cost,
  isMaxed,
  isUnlocked,
  isUpgradeId,
  type Levels,
  nextCost,
  nodeState,
  purchase,
  requirementText,
  TREE_HUB,
  UPGRADE_IDS,
  UPGRADES,
  type UpgradeId,
  upgradeDef,
  zeroLevels,
} from '../src/rules/upgrades';

/** SPEC section 5, row by row: id, name, max, base cost, growth, requirements. */
const SPEC: [UpgradeId, string, number, number, number, string][] = [
  ['power', 'Pulse Power', 10, 12, 2.0, ''],
  ['quick', 'Quick Pulse', 8, 25, 2.0, 'power 1'],
  ['flaw', 'Critical Flaw', 5, 400, 2.2, 'power 3'],
  ['fracture', 'Fracture', 5, 1000, 2.3, 'flaw 1'],
  ['overcharge', 'Overcharge', 5, 5000, 2.9, 'power 6'],
  ['wide', 'Wide Pulse', 8, 15, 1.8, ''],
  ['chain', 'Chain Lightning', 5, 750, 2.4, 'wide 2'],
  ['shock', 'Shockwave', 5, 1500, 2.6, 'wide 4'],
  ['seeds', 'Volatile Seeds', 3, 6000, 3.4, 'shock 1'],
  ['giant', 'Giant Pulse', 3, 10000, 3.4, 'wide 6'],
  ['value', 'Shard Value', 10, 25, 1.8, ''],
  ['magnet', 'Magnet', 5, 60, 2.2, ''],
  ['gilded', 'Gilded Veins', 5, 500, 2.4, 'value 2'],
  ['momentum', 'Momentum', 5, 600, 2.4, 'value 3'],
  ['rich', 'Rich Veins', 5, 7500, 3.1, 'value 6'],
  ['time', 'Extra Time', 6, 40, 2.2, ''],
  ['dense', 'Dense Field', 8, 30, 2.0, ''],
  ['drones', 'Drones', 4, 2000, 2.7, 'dense 2'],
  ['deep', 'Deep Veins', 3, 1200, 12, 'dense 3'],
  ['overtime', 'Overtime', 3, 4000, 3.4, 'time 3'],
  ['core', 'Core Breaker', 1, 300000, 1, 'overcharge 1, deep 2'],
];

function withLevels(overrides: Partial<Levels>): Levels {
  return { ...zeroLevels(), ...overrides };
}

describe('upgrade table', () => {
  it('has 20 upgrades with 111 levels, plus the capstone', () => {
    const regular = UPGRADES.filter((def) => def.branch !== 'capstone');
    expect(regular.length).toBe(20);
    expect(regular.reduce((sum, def) => sum + def.maxLevel, 0)).toBe(111);
    expect(UPGRADES.filter((def) => def.branch === 'capstone').map((def) => def.id)).toEqual([
      'core',
    ]);
    expect(UPGRADES.map((def) => def.id)).toEqual([...UPGRADE_IDS]);
  });

  it('has five upgrades in each of the four branches', () => {
    for (const branch of ['force', 'reach', 'fortune', 'time']) {
      expect(UPGRADES.filter((def) => def.branch === branch).length, branch).toBe(5);
    }
  });

  for (const [id, name, max, base, growth, requires] of SPEC) {
    it(`${id} matches the spec row`, () => {
      const def = upgradeDef(id);
      expect(def.name).toBe(name);
      expect(def.maxLevel).toBe(max);
      expect(def.baseCost).toBe(base);
      expect(def.growth).toBe(growth);
      expect(def.requires.map((need) => `${need.id} ${need.level}`).join(', ')).toBe(requires);
    });
  }

  it('knows its own ids', () => {
    expect(isUpgradeId('power')).toBe(true);
    expect(isUpgradeId('core')).toBe(true);
    expect(isUpgradeId('laser')).toBe(false);
    expect(isUpgradeId('')).toBe(false);
  });

  it('describes every level of every upgrade', () => {
    for (const def of UPGRADES) {
      for (let level = 1; level <= def.maxLevel; level++) {
        const text = def.effect(level);
        expect(text.length, `${def.id} ${level}`).toBeGreaterThan(3);
        expect(text, `${def.id} ${level}`).not.toMatch(/undefined|NaN/);
      }
    }
    expect(upgradeDef('power').effect(3)).toBe('+3 pulse damage');
    expect(upgradeDef('quick').effect(2)).toBe('Pulse interval x0.81');
    expect(upgradeDef('flaw').effect(5)).toBe('30% crit chance');
    expect(upgradeDef('gilded').effect(1)).toBe('1.5% of spawns are Gilded');
    expect(upgradeDef('giant').effect(1)).toContain('Every 5th pulse');
    expect(upgradeDef('giant').effect(3)).toContain('Every 3rd pulse');
    expect(upgradeDef('deep').effect(1)).toBe('Amethyst crystals spawn');
    expect(upgradeDef('deep').effect(3)).toBe('Amethyst, Ruby and Prism crystals spawn');
    expect(upgradeDef('chain').effect(1)).toContain('1 arc per pulse');
    expect(upgradeDef('drones').effect(4)).toContain('4 drones');
  });
});

describe('cost', () => {
  it('is round(base x growth ^ levels owned) for every level of every upgrade', () => {
    for (const [id, , max, base, growth] of SPEC) {
      for (let owned = 0; owned < max; owned++) {
        expect(cost(id, owned), `${id} ${owned}`).toBe(Math.round(base * growth ** owned));
      }
    }
  });

  it('gives the numbers worked out by hand', () => {
    expect(cost('power', 0)).toBe(12);
    // 12 x 2.0 = 24
    expect(cost('power', 1)).toBe(24);
    // 25 x 2.0 ^ 2 = 100
    expect(cost('quick', 2)).toBe(100);
    // 25 x 1.8 ^ 9 = 4,958.98
    expect(cost('value', 9)).toBe(4959);
    expect(cost('deep', 0)).toBe(1200);
    expect(cost('deep', 1)).toBe(14400);
    expect(cost('deep', 2)).toBe(172800);
    // 5,000 x 2.9 ^ 4 = 353,640.5, and a half rounds up.
    expect(cost('overcharge', 4)).toBe(353641);
    expect(cost('core', 0)).toBe(300000);
  });

  it('gives Infinity as the next cost of a maxed upgrade', () => {
    expect(nextCost(withLevels({ power: 9 }), 'power')).toBe(cost('power', 9));
    expect(nextCost(withLevels({ power: 10 }), 'power')).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('requirements', () => {
  it('leaves the six root upgrades unlocked from the start', () => {
    const open = UPGRADE_IDS.filter((id) => isUnlocked(zeroLevels(), id));
    expect(open).toEqual(['power', 'wide', 'value', 'magnet', 'time', 'dense']);
  });

  it('unlocks an upgrade exactly at the required level', () => {
    expect(isUnlocked(withLevels({ power: 2 }), 'flaw')).toBe(false);
    expect(isUnlocked(withLevels({ power: 3 }), 'flaw')).toBe(true);
    expect(isUnlocked(withLevels({ power: 10 }), 'fracture')).toBe(false);
    expect(isUnlocked(withLevels({ flaw: 1 }), 'fracture')).toBe(true);
    expect(isUnlocked(withLevels({ wide: 5 }), 'giant')).toBe(false);
    expect(isUnlocked(withLevels({ wide: 6 }), 'giant')).toBe(true);
    expect(isUnlocked(withLevels({ dense: 3 }), 'deep')).toBe(true);
    expect(isUnlocked(withLevels({ time: 3 }), 'overtime')).toBe(true);
  });

  it('needs both Overcharge 1 and Deep Veins 2 for Core Breaker', () => {
    expect(isUnlocked(withLevels({ overcharge: 1 }), 'core')).toBe(false);
    expect(isUnlocked(withLevels({ deep: 2 }), 'core')).toBe(false);
    expect(isUnlocked(withLevels({ overcharge: 1, deep: 1 }), 'core')).toBe(false);
    expect(isUnlocked(withLevels({ overcharge: 1, deep: 2 }), 'core')).toBe(true);
  });

  it('words a requirement for the Tree screen', () => {
    expect(requirementText('power')).toBe('');
    expect(requirementText('flaw')).toBe('Pulse Power 3');
    expect(requirementText('core')).toBe('Overcharge 1 and Deep Veins 2');
  });

  it('only requires upgrades that can reach the needed level', () => {
    for (const def of UPGRADES) {
      for (const need of def.requires) {
        expect(need.level).toBeGreaterThanOrEqual(1);
        expect(need.level).toBeLessThanOrEqual(upgradeDef(need.id).maxLevel);
        expect(need.id).not.toBe(def.id);
      }
    }
  });
});

describe('node state and purchase', () => {
  it('reports locked, available, affordable and maxed', () => {
    const levels = withLevels({ power: 10 });
    expect(nodeState(levels, 0, 'power')).toBe('maxed');
    expect(nodeState(levels, 1e9, 'fracture')).toBe('locked');
    expect(nodeState(levels, 14, 'wide')).toBe('available');
    expect(nodeState(levels, 15, 'wide')).toBe('affordable');
    expect(isMaxed(levels, 'power')).toBe(true);
    expect(isMaxed(levels, 'wide')).toBe(false);
  });

  it('buys one level, takes the cost and raises the next cost', () => {
    const game = { bank: 100, levels: zeroLevels() };
    expect(purchase(game, 'power')).toBe(true);
    expect(game.levels.power).toBe(1);
    expect(game.bank).toBe(88);
    expect(purchase(game, 'power')).toBe(true);
    expect(game.levels.power).toBe(2);
    expect(game.bank).toBe(64);
  });

  it('refuses a purchase that is not affordable, locked or maxed', () => {
    const poor = { bank: 11, levels: zeroLevels() };
    expect(purchase(poor, 'power')).toBe(false);
    expect(poor).toEqual({ bank: 11, levels: zeroLevels() });

    const locked = { bank: 1e9, levels: zeroLevels() };
    expect(purchase(locked, 'quick')).toBe(false);
    expect(locked.bank).toBe(1e9);

    const maxed = { bank: 1e9, levels: withLevels({ core: 1, overcharge: 1, deep: 2 }) };
    expect(purchase(maxed, 'core')).toBe(false);
    expect(maxed.levels.core).toBe(1);
  });

  it('can buy every level of every upgrade with a large enough bank', () => {
    const game = { bank: 1e12, levels: zeroLevels() };
    let bought = 0;
    let progress = true;
    while (progress) {
      progress = false;
      for (const id of UPGRADE_IDS) {
        while (purchase(game, id)) {
          bought++;
          progress = true;
        }
      }
    }
    expect(bought).toBe(112);
    for (const def of UPGRADES) expect(game.levels[def.id]).toBe(def.maxLevel);
  });

  it('counts what can be bought right now', () => {
    expect(affordableCount(zeroLevels(), 0)).toBe(0);
    // Pulse Power 12 and Wide Pulse 15.
    expect(affordableCount(zeroLevels(), 15)).toBe(2);
    // All six roots: the dearest is Magnet at 60.
    expect(affordableCount(zeroLevels(), 60)).toBe(6);
    expect(canBuy(zeroLevels(), 60, 'quick')).toBe(false);
  });
});

describe('tree positions', () => {
  const { width, height, hudHeight } = balance.field;

  it('puts each branch in its own quarter around the hub', () => {
    for (const def of UPGRADES) {
      if (def.branch === 'capstone') continue;
      const left = def.branch === 'force' || def.branch === 'fortune';
      const up = def.branch === 'force' || def.branch === 'reach';
      expect(def.x < TREE_HUB.x, def.id).toBe(left);
      expect(def.y < TREE_HUB.y, def.id).toBe(up);
    }
  });

  it('puts Core Breaker on the hub', () => {
    expect(upgradeDef('core')).toMatchObject({ x: TREE_HUB.x, y: TREE_HUB.y });
  });

  it('keeps every node on screen, below the top strip, and apart from the others', () => {
    for (const def of UPGRADES) {
      expect(def.x).toBeGreaterThanOrEqual(80);
      expect(def.x).toBeLessThanOrEqual(width - 80);
      expect(def.y).toBeGreaterThanOrEqual(hudHeight + 40);
      expect(def.y).toBeLessThanOrEqual(height - 90);
    }
    for (let i = 0; i < UPGRADES.length; i++) {
      for (let j = i + 1; j < UPGRADES.length; j++) {
        const a = UPGRADES[i];
        const b = UPGRADES[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} and ${b.id}`).toBeGreaterThanOrEqual(110);
      }
    }
  });

  it('gives every node a glyph', () => {
    const glyphs = UPGRADES.map((def) => def.glyph);
    expect(glyphs.every((glyph) => glyph.length > 0)).toBe(true);
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });
});
