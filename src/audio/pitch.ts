import { balance } from '../rules/balance';

/** Playback rate that raises a sound by `semitones`. 12 semitones is one octave, rate 2. */
export function semitoneRate(semitones: number): number {
  return 2 ** (semitones / 12);
}

/**
 * How many semitones the shatter sound is raised at `combo`: one per `pitchComboStep`
 * combo, up to `pitchMaxSemitones` (SPEC section 8).
 */
export function shatterSemitones(combo: number): number {
  const feel = balance.feel;
  if (!(combo > 0) || !(feel.pitchComboStep > 0)) return 0;
  return Math.min(feel.pitchMaxSemitones, Math.floor(combo / feel.pitchComboStep));
}

/** Playback rate of the shatter sound at `combo`. */
export function shatterRate(combo: number): number {
  return semitoneRate(shatterSemitones(combo));
}

/** Notes of a major scale, in semitones above the root, over one octave. */
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11, 12];

/**
 * Playback rate of the combo chime at `combo`: one step up a major scale for each 10
 * combo, so the chime keeps rising and stays in tune. It tops out an octave up.
 */
export function chimeRate(combo: number): number {
  const step = Math.max(0, Math.floor(combo / 10) - 1);
  return semitoneRate(MAJOR_SCALE[Math.min(step, MAJOR_SCALE.length - 1)]);
}
