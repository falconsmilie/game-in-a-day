/** Colours from SPEC section 7. Crystal colours live with the crystal table in src/rules. */
export const palette = {
  background: 0x0b0d1a,
  hudStrip: 0x11142b,
  accent: 0x7df9ff,
  shards: 0xa8fff0,
  uiText: 0xe8ecff,
  warning: 0xff5a5a,
  blast: 0xff8a3d,
};

/** 0xRRGGBB to the '#rrggbb' string Text styles want. */
export function css(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export const fonts = {
  heading: 'Rajdhani, "Segoe UI", system-ui, sans-serif',
  numbers: '"JetBrains Mono", Consolas, "Courier New", monospace',
};
