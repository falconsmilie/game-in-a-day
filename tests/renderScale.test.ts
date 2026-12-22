import { describe, expect, it } from 'vitest';
import { balance } from '../src/rules/balance';
import { renderScaleFor } from '../src/view/renderScale';

describe('render scale', () => {
  it('uses the spec numbers', () => {
    expect(balance.render).toEqual({ maxScale: 2, scaleStep: 0.25, tolerance: 0.08 });
  });

  it('is 1 when the window is the size of the layout', () => {
    expect(renderScaleFor(1280, 720, 1, 'high')).toBe(1);
  });

  it('follows the window in steps of 0.25', () => {
    expect(renderScaleFor(1600, 900, 1, 'high')).toBe(1.25);
    expect(renderScaleFor(1920, 1080, 1, 'high')).toBe(1.5);
    expect(renderScaleFor(2240, 1260, 1, 'high')).toBe(1.75);
    expect(renderScaleFor(2560, 1440, 1, 'high')).toBe(2);
  });

  it('takes the next step up, so the browser shrinks the canvas instead of stretching it', () => {
    // 1760 px wide needs 1.375; 1.5 covers it.
    expect(renderScaleFor(1760, 990, 1, 'high')).toBe(1.5);
  });

  it('stays on a step for a window just past it', () => {
    // A 1366x768 laptop needs 1.067: not worth half as many pixels again.
    expect(renderScaleFor(1366, 768, 1, 'high')).toBe(1);
    // The 1.25 step reaches to 1.33. 1690 px needs 1.32 and stays; 1720 px needs 1.34.
    expect(renderScaleFor(1690, 951, 1, 'high')).toBe(1.25);
    expect(renderScaleFor(1720, 968, 1, 'high')).toBe(1.5);
  });

  it('counts device pixels, not CSS pixels', () => {
    // Windows at 125% display scaling: 1536x864 CSS pixels on a 1920x1080 screen.
    expect(renderScaleFor(1536, 864, 1.25, 'high')).toBe(1.5);
    expect(renderScaleFor(1280, 720, 2, 'high')).toBe(2);
  });

  it('never goes above the cap', () => {
    expect(renderScaleFor(3840, 2160, 1, 'high')).toBe(2);
    expect(renderScaleFor(2560, 1440, 2, 'high')).toBe(2);
  });

  it('never goes below 1', () => {
    expect(renderScaleFor(640, 360, 1, 'high')).toBe(1);
    expect(renderScaleFor(1280, 720, 0.5, 'high')).toBe(1);
  });

  it('follows the tighter side of a window with another shape', () => {
    // Wide and short: the height limits the canvas to 1280x720.
    expect(renderScaleFor(3000, 720, 1, 'high')).toBe(1);
    // Tall and narrow: the width does.
    expect(renderScaleFor(1920, 3000, 1, 'high')).toBe(1.5);
  });

  it('is always 1 on Low quality', () => {
    expect(renderScaleFor(1920, 1080, 1, 'low')).toBe(1);
    expect(renderScaleFor(3840, 2160, 2, 'low')).toBe(1);
  });

  it('is 1 for a window with no size yet', () => {
    expect(renderScaleFor(0, 0, 1, 'high')).toBe(1);
    expect(renderScaleFor(Number.NaN, 720, 1, 'high')).toBe(1);
    expect(renderScaleFor(1920, 1080, Number.NaN, 'high')).toBe(1);
  });
});
