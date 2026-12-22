import { balance } from '../rules/balance';
import { game, saveGame } from '../store';
import { SOUND_NAMES, SOUNDS, type SoundName } from './sounds';

export type { SoundName } from './sounds';

type Zzfx = typeof import('zzfx')['ZZFX'];

let zzfx: Zzfx | null = null;
let loading = false;
const samples = new Map<SoundName, Float32Array[]>();
const lastPlayed = new Map<SoundName, number>();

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
    for (const name of SOUND_NAMES) {
      samples.set(name, [module.ZZFX.buildSamples(...SOUNDS[name].params)]);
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

/**
 * Plays a sound, unless it is muted or the same sound played less than its `minGapMs`
 * ago. `rate` is the playback rate: 2 is an octave up.
 */
export function playSound(name: SoundName, rate = 1): void {
  if (!zzfx || game.settings.muted) return;
  const buffer = samples.get(name);
  if (!buffer) return;
  const def = SOUNDS[name];
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? Number.NEGATIVE_INFINITY) < def.minGapMs) return;
  lastPlayed.set(name, now);
  zzfx.volume = balance.feel.masterVolume;
  const spread = 1 + (Math.random() * 2 - 1) * def.pitchSpread;
  zzfx.playSamples(buffer, balance.feel.volumes[name], rate * spread);
}

/** Flips the saved mute setting and returns the new value. */
export function toggleMuted(): boolean {
  game.settings.muted = !game.settings.muted;
  saveGame();
  return game.settings.muted;
}
