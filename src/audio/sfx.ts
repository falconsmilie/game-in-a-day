import { balance } from '../rules/balance';
import { game, saveGame } from '../store';
import { SOUND_NAMES, SOUNDS, type SoundName } from './sounds';

export type { SoundName } from './sounds';

/**
 * ZzFX builds the samples; this file plays them. Every sound is built once into an
 * AudioBuffer and has its own gain, and all of them run through one master gain. A play
 * then only makes a buffer source, and muting closes the master gain, which also cuts a
 * sound that is still ringing.
 */
let context: AudioContext | null = null;
let master: GainNode | null = null;
let loading = false;
const buffers = new Map<SoundName, AudioBuffer>();
const gains = new Map<SoundName, GainNode>();
const lastPlayed = new Map<SoundName, number>();
let played = 0;

function applyMasterVolume(): void {
  if (master) master.gain.value = game.settings.muted ? 0 : balance.feel.masterVolume;
}

/**
 * Loads ZzFX and builds every sound once. Call from a click or key press: ZzFX creates
 * its AudioContext on import, and browsers only let audio start after a user gesture.
 */
export async function unlockAudio(): Promise<void> {
  if (context) {
    resumeAudio();
    return;
  }
  if (loading) return;
  loading = true;
  try {
    const { ZZFX } = await import('zzfx');
    const audio = ZZFX.audioContext;
    const output = audio.createGain();
    output.connect(audio.destination);
    for (const name of SOUND_NAMES) {
      const samples = ZZFX.buildSamples(...SOUNDS[name].params);
      const buffer = audio.createBuffer(1, samples.length, ZZFX.sampleRate);
      buffer.getChannelData(0).set(samples);
      buffers.set(name, buffer);
      const gain = audio.createGain();
      gain.connect(output);
      gains.set(name, gain);
    }
    master = output;
    context = audio;
    applyMasterVolume();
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
  if (context?.state !== 'suspended') return;
  // A resume that is still pending when the page reloads is rejected (Firefox reports
  // "Navigated away from page"). There is nothing to do about it: the next gesture on the
  // new page resumes again.
  context.resume().catch(() => {});
}

/**
 * Plays a sound, unless it is muted or the same sound played less than its `minGapMs`
 * ago. `rate` is the playback rate: 2 is an octave up.
 */
export function playSound(name: SoundName, rate = 1): void {
  if (!context || game.settings.muted) return;
  const buffer = buffers.get(name);
  const gain = gains.get(name);
  if (!buffer || !gain) return;
  const def = SOUNDS[name];
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? Number.NEGATIVE_INFINITY) < def.minGapMs) return;
  lastPlayed.set(name, now);

  // Read every time, so the tuning panel's volume sliders work while the game runs.
  applyMasterVolume();
  gain.gain.value = balance.feel.volumes[name];
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * def.pitchSpread);
  source.connect(gain);
  source.start();
  played++;
}

/** Flips the saved mute setting and returns the new value. Muting cuts what is playing. */
export function toggleMuted(): boolean {
  game.settings.muted = !game.settings.muted;
  saveGame();
  applyMasterVolume();
  return game.settings.muted;
}

/** Whether the sounds are built, and how many have been started, for the debug hook. */
export function audioStatus(): { ready: boolean; played: number } {
  return { ready: context !== null, played };
}
