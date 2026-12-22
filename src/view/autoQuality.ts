import { balance } from '../rules/balance';

/** The frame rate is averaged over samples of this length. */
const SAMPLE_SECONDS = 1;
/** A frame longer than this is a stalled tab or a debugger, not a slow machine. */
const STALL_SECONDS = 1;

/**
 * Watches frame times for the automatic switch to Low quality (SPEC section 13): the game
 * switches when the average frame rate has stayed under the floor for long enough.
 */
export interface FrameWatch {
  /** Seconds and frames gathered toward the current sample. */
  seconds: number;
  frames: number;
  /** Samples in a row that came out under the floor. */
  slowSamples: number;
}

export function createFrameWatch(): FrameWatch {
  return { seconds: 0, frames: 0, slowSamples: 0 };
}

export function resetFrameWatch(watch: FrameWatch): void {
  watch.seconds = 0;
  watch.frames = 0;
  watch.slowSamples = 0;
}

/**
 * Adds one frame of `frameSeconds`. Returns true when the frame rate, averaged over each
 * second, has now stayed under `balance.perf.autoLowFps` for `balance.perf.autoLowSeconds`.
 * One second at or above the floor starts the count again, so a single hitch never trips it.
 */
export function watchFrame(watch: FrameWatch, frameSeconds: number): boolean {
  if (!(frameSeconds > 0) || frameSeconds > STALL_SECONDS) {
    resetFrameWatch(watch);
    return false;
  }
  watch.seconds += frameSeconds;
  watch.frames++;
  if (watch.seconds < SAMPLE_SECONDS) return false;

  const fps = watch.frames / watch.seconds;
  watch.seconds = 0;
  watch.frames = 0;
  watch.slowSamples = fps < balance.perf.autoLowFps ? watch.slowSamples + 1 : 0;
  return watch.slowSamples * SAMPLE_SECONDS >= balance.perf.autoLowSeconds;
}
