import { beforeAll, describe, expect, it, vi } from 'vitest';
import { chimeRate, semitoneRate, shatterRate, shatterSemitones } from '../src/audio/pitch';
import { SOUND_NAMES, SOUNDS } from '../src/audio/sounds';
import { balance } from '../src/rules/balance';

describe('the shatter pitch ramp', () => {
  it('rises one semitone per 5 combo', () => {
    expect(shatterSemitones(0)).toBe(0);
    expect(shatterSemitones(4)).toBe(0);
    expect(shatterSemitones(5)).toBe(1);
    expect(shatterSemitones(9)).toBe(1);
    expect(shatterSemitones(10)).toBe(2);
    expect(shatterSemitones(59)).toBe(11);
  });

  it('stops at 12 semitones, one octave', () => {
    expect(shatterSemitones(60)).toBe(12);
    expect(shatterSemitones(5000)).toBe(12);
    expect(shatterRate(60)).toBeCloseTo(2, 10);
    expect(shatterRate(5000)).toBeCloseTo(2, 10);
  });

  it('plays at the normal rate with no combo', () => {
    expect(shatterRate(0)).toBe(1);
    expect(shatterRate(1)).toBe(1);
  });

  it('turns semitones into a playback rate', () => {
    expect(semitoneRate(0)).toBe(1);
    expect(semitoneRate(12)).toBeCloseTo(2, 10);
    expect(semitoneRate(1)).toBeCloseTo(1.0594631, 6);
  });
});

describe('the combo chime', () => {
  it('rises with each 10 combo and tops out an octave up', () => {
    let last = 0;
    for (let combo = 10; combo <= 80; combo += 10) {
      const rate = chimeRate(combo);
      expect(rate).toBeGreaterThan(last);
      last = rate;
    }
    expect(chimeRate(10)).toBe(1);
    expect(chimeRate(80)).toBeCloseTo(2, 10);
    expect(chimeRate(2000)).toBeCloseTo(2, 10);
  });
});

describe('the sound table', () => {
  it('has a volume for every sound and no volume without a sound', () => {
    expect(Object.keys(balance.feel.volumes).sort()).toEqual([...SOUND_NAMES].sort());
    for (const name of SOUND_NAMES) {
      expect(balance.feel.volumes[name]).toBeGreaterThan(0);
      expect(balance.feel.volumes[name]).toBeLessThanOrEqual(1);
    }
  });

  it('plays at most one shatter sound per 40 ms', () => {
    expect(SOUNDS.shatter.minGapMs).toBe(40);
  });

  it('builds every sound without randomness, so a build is repeatable', () => {
    for (const name of SOUND_NAMES) expect(SOUNDS[name].params[1]).toBe(0);
  });
});

describe('the built samples', () => {
  type Zzfx = typeof import('zzfx')['ZZFX'];
  let zzfx: Zzfx;

  beforeAll(async () => {
    // ZzFX makes an AudioContext when it is imported; building samples never uses it.
    vi.stubGlobal('AudioContext', class {});
    zzfx = (await import('zzfx')).ZZFX;
  });

  for (const name of SOUND_NAMES) {
    it(`${name} is audible, finite and does not clip`, () => {
      const samples = zzfx.buildSamples(...SOUNDS[name].params);
      const seconds = samples.length / zzfx.sampleRate;
      expect(seconds).toBeGreaterThan(0.015);
      expect(seconds).toBeLessThan(2);

      let peak = 0;
      let sumSquares = 0;
      for (let i = 0; i < samples.length; i++) {
        const v = samples[i];
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
        sumSquares += v * v;
      }
      expect(peak).toBeGreaterThan(0.2);
      expect(peak).toBeLessThanOrEqual(1.0001);
      // Not a click followed by silence: some energy over the whole length.
      expect(Math.sqrt(sumSquares / samples.length)).toBeGreaterThan(0.03);
    });
  }
});
