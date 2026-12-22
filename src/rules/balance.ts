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
    fieldCap: 14,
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
  /** View-side feedback values. The rules never read these. */
  feel: {
    shatterShake: 2,
    blastShake: 5,
    shakeSeconds: 0.09,
    hitFlashSeconds: 0.06,
    pulseRingSeconds: 0.18,
    blastRingSeconds: 0.3,
    shatterParticlesMin: 8,
    shatterParticlesMax: 14,
    masterVolume: 0.5,
  },
};

export type Balance = typeof balance;
