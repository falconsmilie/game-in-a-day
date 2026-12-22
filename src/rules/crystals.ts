export interface CrystalKind {
  id: string;
  name: string;
  hp: number;
  /** Shards dropped on shatter, before multipliers. */
  shards: number;
  /** Relative spawn weight. 0 = never picked by weight. */
  weight: number;
  radius: number;
  /** 0xRRGGBB, used by the view. */
  color: number;
  /** On shatter, damage dealt to nearby crystals as a multiple of pulse damage. 0 = no blast. */
  blastDamageMult: number;
  blastRadius: number;
  /** Seconds it stays on the field before it vanishes with no drop. 0 = until shattered. */
  lifetime: number;
  /** Deep Veins level that unlocks the kind. 0 = there from the start. */
  deepLevel: number;
  /** View only: the colour drifts slowly round the hue wheel (SPEC section 7). */
  shimmer: boolean;
}

/**
 * Crystal kinds, indexed by position. Adding a row here is all a new kind needs: spawn
 * weights, textures and rules all read this table.
 */
export const CRYSTAL_KINDS: readonly CrystalKind[] = [
  {
    id: 'common',
    name: 'Common',
    hp: 2,
    shards: 1,
    weight: 70,
    radius: 16,
    color: 0x5ad1ff,
    blastDamageMult: 0,
    blastRadius: 0,
    lifetime: 0,
    deepLevel: 0,
    shimmer: false,
  },
  {
    id: 'dense',
    name: 'Dense',
    hp: 14,
    shards: 6,
    weight: 20,
    radius: 24,
    color: 0x4f7cff,
    blastDamageMult: 0,
    blastRadius: 0,
    lifetime: 0,
    deepLevel: 0,
    shimmer: false,
  },
  {
    id: 'volatile',
    name: 'Volatile',
    hp: 6,
    shards: 2,
    weight: 10,
    radius: 18,
    color: 0xff6b4a,
    blastDamageMult: 3,
    blastRadius: 120,
    lifetime: 0,
    deepLevel: 0,
    shimmer: false,
  },
  {
    // Never picked by weight: a spawn becomes Gilded on the Gilded Veins chance.
    id: 'gilded',
    name: 'Gilded',
    hp: 10,
    shards: 30,
    weight: 0,
    radius: 20,
    color: 0xffd34d,
    blastDamageMult: 0,
    blastRadius: 0,
    lifetime: 4,
    deepLevel: 0,
    shimmer: false,
  },
  {
    id: 'amethyst',
    name: 'Amethyst',
    hp: 60,
    shards: 30,
    weight: 14,
    radius: 30,
    color: 0xb57bff,
    blastDamageMult: 0,
    blastRadius: 0,
    lifetime: 0,
    deepLevel: 1,
    shimmer: false,
  },
  {
    id: 'ruby',
    name: 'Ruby',
    hp: 400,
    shards: 240,
    weight: 10,
    radius: 36,
    color: 0xff4d7a,
    blastDamageMult: 0,
    blastRadius: 0,
    lifetime: 0,
    deepLevel: 2,
    shimmer: false,
  },
  {
    id: 'prism',
    name: 'Prism',
    hp: 2500,
    shards: 1800,
    weight: 7,
    radius: 44,
    color: 0xffffff,
    blastDamageMult: 0,
    blastRadius: 0,
    lifetime: 0,
    deepLevel: 3,
    shimmer: true,
  },
  {
    // Never spawned by weight: Core Breaker puts one at the centre of every run.
    id: 'core',
    name: 'Core',
    hp: 75000,
    shards: 0,
    weight: 0,
    radius: 110,
    color: 0xc8f6ff,
    blastDamageMult: 0,
    blastRadius: 0,
    lifetime: 0,
    deepLevel: 0,
    shimmer: false,
  },
];

/** Index of a kind by id, or -1. */
export function kindIndex(id: string): number {
  for (let i = 0; i < CRYSTAL_KINDS.length; i++) {
    if (CRYSTAL_KINDS[i].id === id) return i;
  }
  return -1;
}
