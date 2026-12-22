/** Colours from SPEC section 7. Crystal colours live with the crystal table in src/rules. */
export const palette = {
  background: 0x0b0d1a,
  hudStrip: 0x11142b,
  accent: 0x7df9ff,
  shards: 0xa8fff0,
  uiText: 0xe8ecff,
  warning: 0xff5a5a,
  blast: 0xff8a3d,
  gold: 0xffd34d,
  panel: 0x161a36,
  /** A panel or button under the pointer. */
  panelHover: 0x222a55,
  locked: 0x59608a,
  /** Text on a locked node: dimmer than live text, still readable on the background. */
  lockedText: 0x9aa1c8,
};

/** One colour per Tree branch, taken from the crystal colours of SPEC section 7. */
export const branchColors = {
  force: 0xff6b4a,
  reach: 0x7df9ff,
  fortune: 0xffd34d,
  time: 0xb57bff,
  capstone: 0xe8ecff,
};

/** 0xRRGGBB to the '#rrggbb' string Text styles want. */
export function css(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** Rajdhani for headings and labels, JetBrains Mono for numbers (SPEC section 7). */
export const fonts = {
  heading: 'Rajdhani, "Segoe UI", system-ui, sans-serif',
  numbers: '"JetBrains Mono", Consolas, "Courier New", monospace',
};
