/**
 * Every tunable number. Starting values come from SPEC.md; the tuning panel edits this
 * object live in dev builds, so it is deliberately mutable.
 */
export const balance = {
  field: {
    /** Logical canvas size. */
    width: 1280,
    height: 720,
    /** The HUD strip across the top; the playfield is everything below it. */
    hudHeight: 80,
    /** Crystals are kept this far inside the playfield edges. */
    margin: 40,
  },
  run: {
    seconds: 45,
    /** The timer shows its warning state for this many final seconds. */
    warningSeconds: 5,
    /** The last stretch of game time plays slowed down. */
    finalSlowSeconds: 1,
    finalSlowScale: 0.5,
    /** Share of a loose piece's value that still counts when time runs out. */
    sweepShare: 0.5,
  },
  pulse: {
    interval: 0.4,
    damage: 1,
    radius: 70,
    critChance: 0,
    critMult: 2,
  },
  spawn: {
    fieldCap: 12,
    /** Crystals per second while the field is below its cap. */
    rate: 3,
    /** Below this fraction of the cap the spawn rate is multiplied. */
    lowFieldFraction: 0.5,
    lowFieldRateMult: 2,
    /** Extra gap between two crystals, on top of both radii. */
    spacing: 8,
    /** Positions tried before a spawn is skipped. */
    tries: 8,
    scaleInSeconds: 0.15,
  },
  shards: {
    maxPiecesPerDrop: 6,
    scatterSeconds: 0.25,
    scatterSpeedMin: 140,
    scatterSpeedMax: 320,
    magnetRadius: 120,
    magnetMaxSpeed: 1400,
    magnetAccel: 6000,
    collectRadius: 24,
  },
  combo: {
    window: 1.5,
    /** Multiplier gained per combo step. */
    step: 0.05,
    maxMult: 2,
  },
  /** What one level of each upgrade does (SPEC section 5). Costs are in the upgrade table. */
  upgrades: {
    /** Pulse Power: pulse damage added. */
    powerDamage: 1,
    /** Quick Pulse: the pulse interval is multiplied by this. */
    quickIntervalMult: 0.9,
    /** Critical Flaw: crit chance added. */
    flawCritChance: 0.06,
    /** Fracture: crit multiplier added. */
    fractureCritMult: 0.5,
    /** Overcharge: pulse damage is multiplied by this. */
    overchargeDamageMult: 1.5,
    /** Wide Pulse: share of the base pulse radius added. */
    wideRadius: 0.12,
    /** Shockwave: share of a shattered crystal's max HP dealt to its neighbours. */
    shockDamage: 0.1,
    /** Volatile Seeds: share of the base Volatile spawn weight and blast damage added. */
    seedsWeight: 1,
    seedsBlast: 0.5,
    /** Shard Value: share of the base shard value added. */
    valueBonus: 0.2,
    /** Magnet: share of the base magnet radius added. */
    magnetRadius: 0.4,
    /** Gilded Veins: chance added that a spawn is Gilded. */
    gildedChance: 0.015,
    /** Momentum: seconds added to the combo window, and multiplier added to the combo cap. */
    momentumWindow: 0.3,
    momentumCap: 0.5,
    /** Rich Veins: shard value is multiplied by this. */
    richMult: 1.4,
    /** Extra Time: seconds added to the run. */
    timeSeconds: 5,
    /** Dense Field: crystals added to the field cap; the spawn rate is multiplied. */
    denseCap: 5,
    denseRateMult: 1.08,
    /** Overtime: seconds one Gilded shatter adds, and the most a run can gain per level. */
    overtimeSeconds: 1,
    overtimeMaxSeconds: 3,
  },
  chain: {
    /** Arcs reach crystals this far from the cursor. */
    range: 320,
    /** Share of the pulse's damage one arc deals. */
    damageMult: 0.5,
  },
  shock: {
    radius: 110,
  },
  giant: {
    /** Every Nth pulse is giant, by Giant Pulse level. */
    every: [5, 4, 3],
    radiusMult: 1.5,
    damageMult: 2,
  },
  drones: {
    /** Seconds between two hits of the same drone. */
    interval: 0.8,
    range: 260,
    /** Share of pulse damage one drone hit deals. */
    damageMult: 0.5,
    /** View only: how far from the cursor the drones circle. */
    orbitRadius: 90,
  },
  core: {
    /** No other crystal spawns with any part of it this close to the Core's centre. */
    clearance: 150,
  },
  /** How large the game is drawn (SPEC section 3). The rules never read these. */
  render: {
    /** Most canvas pixels per game pixel: 2 is a 2560x1440 canvas. */
    maxScale: 2,
    /** The render scale moves in steps of this size. */
    scaleStep: 0.25,
    /** A window this little past a step stays on that step. */
    tolerance: 0.08,
  },
  /** The automatic switch to Low quality (SPEC section 13). The rules never read these. */
  perf: {
    /** The frame rate, averaged over each second, that counts as too slow. */
    autoLowFps: 45,
    /** How long it has to stay that slow before the game switches to Low. */
    autoLowSeconds: 3,
  },
  /** View-side feedback values. The rules never read these. */
  feel: {
    /** Screen shake, in game pixels. */
    shatterShake: 5,
    blastShake: 5,
    coreBreakShake: 14,
    shakeSeconds: 0.09,
    /** A hit crystal turns white for this long, and dips to `squashScale` and back. */
    hitFlashSeconds: 0.06,
    squashSeconds: 0.1,
    squashScale: 0.9,
    pulseRingSeconds: 0.18,
    blastRingSeconds: 0.3,
    shockRingSeconds: 0.18,
    /** Chain Lightning arcs and drone shots stay on screen this long. */
    boltSeconds: 0.08,
    shatterParticlesMin: 8,
    shatterParticlesMax: 14,
    gildedSparkles: 10,
    coreBreakParticles: 240,
    /** A hit shows a damage number when it crits or takes this share of the crystal's max HP. */
    damageNumberShare: 0.1,
    damageNumberSeconds: 0.6,
    /** The Core explosion plays for this long, slowed to `coreBreakSlowScale`, before the Win screen. */
    coreBreakSeconds: 1.5,
    coreBreakSlowScale: 0.3,
    /**
     * Bloom on High quality (SPEC section 7). Pixels brighter than the threshold spread
     * out by the blur radius, in game pixels, and are added back at this strength.
     */
    bloomThreshold: 0.6,
    bloomBlur: 1.5,
    bloomStrength: 0.7,
    /** The shatter sound rises one semitone per this many combo, up to the cap. */
    pitchComboStep: 5,
    pitchMaxSemitones: 12,
    masterVolume: 0.5,
    /** Loudness of each sound, before the master volume. The sounds are in `src/audio/sounds.ts`. */
    volumes: {
      tick: 0.15,
      hit: 0.35,
      crit: 0.45,
      shatter: 0.6,
      blast: 0.8,
      zap: 0.3,
      collect: 0.4,
      chime: 0.45,
      ping: 0.4,
      warn: 0.4,
      timeup: 0.5,
      buy: 0.45,
      deny: 0.5,
      knock: 0.7,
      coreBreak: 0.9,
    },
  },
};

export type Balance = typeof balance;
