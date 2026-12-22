import { balance } from '../rules/balance';
import type { Quality } from '../rules/game';

/**
 * How many canvas pixels one game pixel is drawn with, for a window and a Quality setting.
 *
 * The game is laid out on 1280x720. Drawn at that size and stretched by the browser, it
 * goes soft in any larger window, so High quality draws it at about the size it is shown
 * at, in steps and up to a cap. Low quality always draws 1280x720.
 *
 * `parentWidth` and `parentHeight` are the space the canvas may fill, in CSS pixels.
 */
export function renderScaleFor(
  parentWidth: number,
  parentHeight: number,
  pixelRatio: number,
  quality: Quality,
): number {
  if (quality === 'low') return 1;
  const { width, height } = balance.field;
  const { maxScale, scaleStep, tolerance } = balance.render;
  const needed = Math.min(parentWidth / width, parentHeight / height) * pixelRatio;
  // Also catches a window with no size yet, and a missing pixel ratio.
  if (!(needed > 1)) return 1;
  // The next step up, unless the last step is within the tolerance: a stretch of a few
  // percent is not worth half as many pixels again.
  const stepped = Math.ceil((needed - tolerance) / scaleStep) * scaleStep;
  return Math.min(maxScale, Math.max(1, stepped));
}
