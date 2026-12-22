/** The 21 positional ZzFX parameters; holes take ZzFX's defaults. */
export type SoundParams = (number | undefined)[];

export interface SoundDef {
  params: SoundParams;
  /** Random pitch spread, as a fraction, so repeats do not sound stamped. */
  pitchSpread: number;
  /** Shortest gap between two plays of this sound, in ms. */
  minGapMs: number;
}

/**
 * One sound per Audio cell of the feel list (SPEC section 8).
 *
 * Positional order: volume, randomness, frequency, attack, sustain, release, shape,
 * shapeCurve, slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise, modulation,
 * bitCrush, delay, sustainVolume, decay, tremolo, filter.
 *
 * Shapes: 0 sine, 1 triangle, 2 saw, 3 tan, 4 noise. A slide of 1 moves the pitch by
 * 500 Hz per second. A positive filter is a high-pass, a negative one a low-pass.
 * Randomness is 0 everywhere: the samples are built once, and `pitchSpread` varies each
 * play instead. Loudness is per sound in `balance.feel.volumes`.
 */
export const SOUNDS = {
  /** Pulse fires and hits nothing: a soft tick. */
  tick: {
    params: [1, 0, 320, 0, 0.004, 0.02, 0, 1.2],
    pitchSpread: 0.03,
    minGapMs: 60,
  },
  /** Hit: a short click. */
  hit: {
    params: [1, 0, 640, 0, 0.005, 0.03, 1, 1.6, 0, 0, 0, 0, 0, 0.4],
    pitchSpread: 0.06,
    minGapMs: 50,
  },
  /** Crit: a higher click, with a small jump up. */
  crit: {
    params: [1, 0, 1150, 0, 0.008, 0.06, 1, 1.4, 0, 0, 350, 0.015, 0, 0.3],
    pitchSpread: 0.04,
    minGapMs: 50,
  },
  /** Shatter: a glass crack, bright noise that falls away. */
  shatter: {
    params: [1, 0, 1400, 0, 0.01, 0.16, 4, 1, -8, 0, 0, 0, 0, 0.6, 0, 0.05, 0, 0.7, 0.02],
    pitchSpread: 0.03,
    // SPEC section 8: at most one shatter sound per 40 ms.
    minGapMs: 40,
  },
  /** Volatile blast: a low thump, 110 Hz falling to about 45 Hz. */
  blast: {
    params: [
      1, 0, 110, 0.004, 0.03, 0.26, 0, 1.4, -0.43, 0, 0, 0, 0, 0.7, 0, 0, 0, 0.8, 0.02, 0, -700,
    ],
    pitchSpread: 0.05,
    minGapMs: 70,
  },
  /** Chain arc: a zap, a saw that drops fast. */
  zap: {
    params: [1, 0, 1500, 0, 0.01, 0.06, 2, 0.8, -30, 0, 0, 0, 0, 0.4, 0, 0.08],
    pitchSpread: 0.1,
    minGapMs: 80,
  },
  /** Shard collected: a soft rising blip. */
  collect: {
    params: [1, 0, 1200, 0, 0.01, 0.06, 0, 1, 0, 0, 400, 0.02],
    pitchSpread: 0.04,
    minGapMs: 30,
  },
  /** Combo passes each 10: a chime that jumps up a fifth. */
  chime: {
    params: [1, 0, 784, 0.004, 0.05, 0.24, 0, 1, 0, 0, 392, 0.06, 0, 0, 0, 0, 0.05, 0.7, 0.03],
    pitchSpread: 0,
    minGapMs: 120,
  },
  /** Gilded spawns: a bright ping. */
  ping: {
    params: [1, 0, 1760, 0, 0.02, 0.3, 0, 1.2, 0, 0, 0, 0, 0, 0, 0, 0, 0.06, 0.6, 0.02],
    pitchSpread: 0.02,
    minGapMs: 100,
  },
  /** Each of the last five seconds: a tick. */
  warn: {
    params: [1, 0, 520, 0, 0.03, 0.05, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8],
    pitchSpread: 0,
    minGapMs: 200,
  },
  /** Time-up: a descending sweep, 660 Hz down to about 200 Hz. */
  timeup: {
    params: [1, 0, 660, 0.01, 0.12, 0.36, 1, 1, -1.9, 0, 0, 0, 0, 0, 0, 0, 0.06, 0.7, 0.05],
    pitchSpread: 0,
    minGapMs: 500,
  },
  /** Purchase: a confirm tone, two notes going up. */
  buy: {
    params: [1, 0, 523, 0.004, 0.06, 0.14, 1, 1.2, 0, 0, 262, 0.06, 0, 0, 0, 0, 0, 0.8, 0.02],
    pitchSpread: 0.02,
    minGapMs: 60,
  },
  /** Cannot afford: a dull thud. */
  deny: {
    params: [1, 0, 120, 0, 0.02, 0.09, 0, 1.8, -0.3, 0, 0, 0, 0, 0.5, 0, 0, 0, 0.8, 0, 0, -500],
    pitchSpread: 0.03,
    minGapMs: 120,
  },
  /** Core hit: a deep knock. */
  knock: {
    params: [1, 0, 72, 0, 0.02, 0.12, 0, 2, -0.15, 0, 0, 0, 0, 0.2, 0, 0, 0, 0.9, 0.01, 0, -400],
    pitchSpread: 0.04,
    minGapMs: 110,
  },
  /** Core breaks: a long shatter with an echo. */
  coreBreak: {
    params: [1, 0, 900, 0.01, 0.25, 1.1, 4, 1.2, -1, 0, 0, 0, 0, 0.8, 0, 0.06, 0.12, 0.6, 0.1],
    pitchSpread: 0,
    minGapMs: 1000,
  },
} satisfies Record<string, SoundDef>;

export type SoundName = keyof typeof SOUNDS;

export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[];
