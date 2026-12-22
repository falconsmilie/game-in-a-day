import type { ZzfxParams } from 'zzfx';
import { balance } from '../rules/balance';
import { game, saveGame } from '../store';

export type SoundName = 'hit' | 'shatter' | 'collect';

interface SoundDef {
  /** ZzFX parameters, in ZzFX's positional order. */
  params: ZzfxParams;
  volume: number;
  /** Random pitch spread, as a fraction, so repeats do not sound stamped. */
  pitchSpread: number;
  /** Shortest gap between two plays of this sound, in ms. */
  minGapMs: number;
}

// Positional order: volume, randomness, frequency, attack, sustain, release, shape,
// shapeCurve, slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise,
// modulation, bitCrush, delay, sustainVolume, decay, tremolo, filter.
const SOUNDS: Record<SoundName, SoundDef> = {
  // Short click.
  hit: {
    params: [1, 0, 640, 0, 0.005, 0.03, 1, 1.6, 0, 0, 0, 0, 0, 0.4],
    volume: 0.35,
    pitchSpread: 0.06,
    minGapMs: 50,
  },
  // Glass crack: bright noise that falls away.
  shatter: {
    params: [1, 0, 1400, 0, 0.01, 0.16, 4, 1, -8, 0, 0, 0, 0, 0.6, 0, 0.05, 0, 0.7, 0.02],
    volume: 0.6,
    pitchSpread: 0.08,
    minGapMs: 40,
  },
  // Soft rising blip.
  collect: {
    params: [1, 0, 1200, 0, 0.01, 0.06, 0, 1, 0, 0, 400, 0.02],
    volume: 0.4,
    pitchSpread: 0.04,
    minGapMs: 30,
  },
};

type Zzfx = typeof import('zzfx')['ZZFX'];

let zzfx: Zzfx | null = null;
let loading = false;
const samples: Partial<Record<SoundName, Float32Array[]>> = {};
const lastPlayed: Record<SoundName, number> = { hit: 0, shatter: 0, collect: 0 };

/**
 * Loads ZzFX and builds every sound once. Call from a click or key press: ZzFX creates
 * its AudioContext on import, and browsers only let audio start after a user gesture.
 */
export async function unlockAudio(): Promise<void> {
  if (zzfx) {
    resumeAudio();
    return;
  }
  if (loading) return;
  loading = true;
  try {
    const module = await import('zzfx');
    module.ZZFX.volume = balance.feel.masterVolume;
    for (const name of Object.keys(SOUNDS) as SoundName[]) {
      samples[name] = [module.ZZFX.buildSamples(...SOUNDS[name].params)];
    }
    zzfx = module.ZZFX;
    resumeAudio();
  } catch (error) {
    // The game is fully playable without sound, so a failure here must not stop it.
    console.warn('Audio is unavailable:', error);
  } finally {
    loading = false;
  }
}

/** Some browsers suspend the context until a gesture; resuming is cheap and idempotent. */
export function resumeAudio(): void {
  if (zzfx && zzfx.audioContext.state === 'suspended') void zzfx.audioContext.resume();
}

export function playSound(name: SoundName): void {
  if (!zzfx || game.settings.muted) return;
  const buffer = samples[name];
  if (!buffer) return;
  const def = SOUNDS[name];
  const now = performance.now();
  if (now - lastPlayed[name] < def.minGapMs) return;
  lastPlayed[name] = now;
  zzfx.volume = balance.feel.masterVolume;
  zzfx.playSamples(buffer, def.volume, 1 + (Math.random() * 2 - 1) * def.pitchSpread);
}

/** Flips the saved mute setting and returns the new value. */
export function toggleMuted(): boolean {
  game.settings.muted = !game.settings.muted;
  saveGame();
  return game.settings.muted;
}
