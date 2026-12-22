import { balance } from './balance';
import { CRYSTAL_KINDS } from './crystals';
import { type Levels, zeroLevels } from './upgrades';

/** The player's numbers for one run, worked out from upgrade levels and the balance table. */
export interface RunStats {
  runSeconds: number;
  pulseInterval: number;
  pulseDamage: number;
  pulseRadius: number;
  critChance: number;
  critMult: number;
  /** Every Nth pulse is giant. 0 = never. */
  giantEvery: number;
  /** Chain Lightning arcs after a pulse that hit something. */
  chainArcs: number;
  /** Share of a shattered crystal's max HP dealt to its neighbours. 0 = no Shockwave. */
  shockDamage: number;
  /** Multiplies the blast damage of a Volatile. */
  blastMult: number;
  drones: number;
  fieldCap: number;
  spawnRate: number;
  /** Spawn weight per crystal kind, parallel to CRYSTAL_KINDS. 0 means locked. */
  spawnWeights: number[];
  /** Chance that a spawn is Gilded instead of a weighted pick. */
  gildedChance: number;
  /** Most seconds Gilded shatters can add to one run. 0 = no Overtime. */
  overtimeMax: number;
  magnetRadius: number;
  comboWindow: number;
  comboMaxMult: number;
  shardValueMult: number;
  /** The Core sits in the field. */
  hasCore: boolean;
}

/** Every stat for a set of upgrade levels (SPEC section 5). */
export function deriveStats(levels: Levels): RunStats {
  const u = balance.upgrades;

  const spawnWeights: number[] = [];
  for (let i = 0; i < CRYSTAL_KINDS.length; i++) {
    const kind = CRYSTAL_KINDS[i];
    let weight = kind.deepLevel <= levels.deep ? kind.weight : 0;
    // Volatile Seeds raises the weight of every kind that blasts.
    if (kind.blastRadius > 0) weight *= 1 + u.seedsWeight * levels.seeds;
    spawnWeights.push(weight);
  }

  const giantSteps = balance.giant.every;
  const giantLevel = Math.min(levels.giant, giantSteps.length);

  return {
    runSeconds: balance.run.seconds + u.timeSeconds * levels.time,
    pulseInterval: balance.pulse.interval * u.quickIntervalMult ** levels.quick,
    pulseDamage:
      (balance.pulse.damage + u.powerDamage * levels.power) *
      u.overchargeDamageMult ** levels.overcharge,
    pulseRadius: balance.pulse.radius * (1 + u.wideRadius * levels.wide),
    critChance: Math.min(1, balance.pulse.critChance + u.flawCritChance * levels.flaw),
    critMult: balance.pulse.critMult + u.fractureCritMult * levels.fracture,
    giantEvery: giantLevel > 0 ? giantSteps[giantLevel - 1] : 0,
    chainArcs: levels.chain,
    shockDamage: u.shockDamage * levels.shock,
    blastMult: 1 + u.seedsBlast * levels.seeds,
    drones: levels.drones,
    fieldCap: balance.spawn.fieldCap + u.denseCap * levels.dense,
    spawnRate: balance.spawn.rate * u.denseRateMult ** levels.dense,
    spawnWeights,
    gildedChance: Math.min(1, u.gildedChance * levels.gilded),
    overtimeMax: u.overtimeMaxSeconds * levels.overtime,
    magnetRadius: balance.shards.magnetRadius * (1 + u.magnetRadius * levels.magnet),
    comboWindow: balance.combo.window + u.momentumWindow * levels.momentum,
    comboMaxMult: balance.combo.maxMult + u.momentumCap * levels.momentum,
    shardValueMult: (1 + u.valueBonus * levels.value) * u.richMult ** levels.rich,
    hasCore: levels.core > 0,
  };
}

/** Stats with zero upgrades. */
export function baseStats(): RunStats {
  return deriveStats(zeroLevels());
}
