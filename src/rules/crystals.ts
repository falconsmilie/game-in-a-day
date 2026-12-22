export interface CrystalKind {
  id: string;
  name: string;
  hp: number;
  /** Shards dropped on shatter, before multipliers. */
  shards: number;
  /** Relative spawn weight. */
  weight: number;
  radius: number;
  /** 0xRRGGBB, used by the view. */
  color: number;
  /** On shatter, damage dealt to nearby crystals as a multiple of pulse damage. 0 = no blast. */
  blastDamageMult: number;
  blastRadius: number;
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
  },
];

/** Index of a kind by id, or -1. */
export function kindIndex(id: string): number {
  for (let i = 0; i < CRYSTAL_KINDS.length; i++) {
    if (CRYSTAL_KINDS[i].id === id) return i;
  }
  return -1;
}
