import { describe, expect, it } from 'vitest';
import { balance } from '../src/rules/balance';
import { createFrameWatch, type FrameWatch, watchFrame } from '../src/view/autoQuality';

/** Feeds `seconds` of frames at a steady rate. Returns the second at which it tripped, or -1. */
function feed(watch: FrameWatch, fps: number, seconds: number): number {
  const frames = Math.round(fps * seconds);
  for (let i = 1; i <= frames; i++) {
    if (watchFrame(watch, 1 / fps)) return i / fps;
  }
  return -1;
}

describe('the automatic switch to Low quality', () => {
  it('uses the spec numbers: under 45 frames per second for 3 seconds', () => {
    expect(balance.perf).toEqual({ autoLowFps: 45, autoLowSeconds: 3 });
  });

  it('never trips at 60 frames per second', () => {
    expect(feed(createFrameWatch(), 60, 60)).toBe(-1);
  });

  it('never trips at 45 frames per second or just above', () => {
    expect(feed(createFrameWatch(), 46, 60)).toBe(-1);
    expect(feed(createFrameWatch(), 50, 60)).toBe(-1);
  });

  it('trips after 3 seconds at 30 frames per second, and not before', () => {
    const watch = createFrameWatch();
    expect(feed(watch, 30, 2.9)).toBe(-1);
    const at = feed(watch, 30, 1);
    expect(at).toBeGreaterThan(0);
    expect(2.9 + at).toBeGreaterThanOrEqual(3);
    expect(2.9 + at).toBeLessThan(3.2);
  });

  it('trips just under the floor', () => {
    const at = feed(createFrameWatch(), 44, 10);
    expect(at).toBeGreaterThanOrEqual(3);
    expect(at).toBeLessThan(3.2);
  });

  it('starts counting again after one good second', () => {
    const watch = createFrameWatch();
    expect(feed(watch, 30, 2.5)).toBe(-1);
    expect(feed(watch, 60, 1.5)).toBe(-1);
    // Two more slow seconds are not three in a row.
    expect(feed(watch, 30, 2)).toBe(-1);
    expect(feed(watch, 30, 1.5)).toBeGreaterThan(0);
  });

  it('is not tripped by a single long hitch', () => {
    const watch = createFrameWatch();
    for (let second = 0; second < 30; second++) {
      // Half a second lost to one frame, then smooth again.
      expect(watchFrame(watch, 0.5)).toBe(false);
      expect(feed(watch, 60, 2.5)).toBe(-1);
    }
  });

  it('ignores a stalled frame, such as a tab coming back, and starts over', () => {
    const watch = createFrameWatch();
    expect(feed(watch, 30, 2.5)).toBe(-1);
    expect(watchFrame(watch, 5)).toBe(false);
    expect(watch).toEqual({ seconds: 0, frames: 0, slowSamples: 0 });
    expect(feed(watch, 30, 2.9)).toBe(-1);
    expect(feed(watch, 30, 0.5)).toBeGreaterThan(0);
  });

  it('ignores a frame with no length', () => {
    const watch = createFrameWatch();
    expect(watchFrame(watch, 0)).toBe(false);
    expect(watchFrame(watch, Number.NaN)).toBe(false);
    expect(watch.frames).toBe(0);
  });

  it('still trips on a very slow machine', () => {
    // Five frames a second: each sample is over as soon as it has a second of frames.
    const at = feed(createFrameWatch(), 5, 10);
    expect(at).toBeGreaterThanOrEqual(3);
    expect(at).toBeLessThan(3.5);
  });
});
