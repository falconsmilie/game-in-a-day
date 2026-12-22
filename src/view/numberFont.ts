import Phaser from 'phaser';
import { css, fonts, palette } from './palette';
import { TEXTURE_SCALE } from './textures';

/**
 * Bitmap fonts for numbers that change many times a second. A Text redraws a canvas and
 * uploads a texture on every change; a BitmapText only moves quads. The glyphs are drawn
 * once at boot from the number font, so they match the rest of the screen.
 */
export const NUMBER_FONT = 'numbers';
export const NUMBER_FONT_GOLD = 'numbers-gold';

/** Everything `formatNumber` and `formatDamage` can produce, plus a few signs. */
const CHARS = '0123456789.kMBT+-x%';
/** Size the glyphs are drawn at, in game pixels. Shown larger than this, they go soft. */
const GLYPH_PX = 32;
const TEXTURE_KEY = 'number-glyphs';
/** A digit of the number font is this wide, as a share of the font size. */
const ADVANCE = 0.6;
/** Texture pixels per glyph cell. The cell is wider than the glyph to hold its outline. */
const CELL_WIDTH = Math.ceil(GLYPH_PX * TEXTURE_SCALE * 0.75);
const CELL_HEIGHT = Math.ceil(GLYPH_PX * TEXTURE_SCALE * 1.25);
const OUTLINE = 4 * TEXTURE_SCALE;

/** The `size` to give a BitmapText so its digits are as tall as Text at `fontPx`. */
export function numberSize(fontPx: number): number {
  // A retro font measures its size by the cell width, not the glyph height.
  return (fontPx * CELL_WIDTH) / (GLYPH_PX * TEXTURE_SCALE);
}

/**
 * Letter spacing that takes back the room the outline adds to each cell, so digits sit as
 * close as the font sets them. BitmapText spacing is in font units, so one value fits
 * every size.
 */
export const NUMBER_SPACING = Math.round(GLYPH_PX * TEXTURE_SCALE * ADVANCE) - CELL_WIDTH;

/** Draws the glyphs and registers both fonts. Call once, after the web fonts have loaded. */
export function createNumberFonts(scene: Phaser.Scene): void {
  const rows = [palette.uiText, palette.gold];
  const texture = scene.textures.createCanvas(
    TEXTURE_KEY,
    CELL_WIDTH * CHARS.length,
    CELL_HEIGHT * rows.length,
  );
  if (!texture) return;
  const context = texture.getContext();
  context.font = `700 ${GLYPH_PX * TEXTURE_SCALE}px ${fonts.numbers}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = OUTLINE;
  // A dark outline keeps a number readable over a bright crystal or a burst of particles.
  context.strokeStyle = css(palette.background);
  for (let row = 0; row < rows.length; row++) {
    context.fillStyle = css(rows[row]);
    const y = CELL_HEIGHT * (row + 0.5);
    for (let i = 0; i < CHARS.length; i++) {
      const x = CELL_WIDTH * (i + 0.5);
      context.strokeText(CHARS[i], x, y);
      context.fillText(CHARS[i], x, y);
    }
  }
  texture.refresh();

  const keys = [NUMBER_FONT, NUMBER_FONT_GOLD];
  for (let row = 0; row < rows.length; row++) {
    const font = Phaser.GameObjects.RetroFont.Parse(scene, {
      image: TEXTURE_KEY,
      width: CELL_WIDTH,
      height: CELL_HEIGHT,
      chars: CHARS,
      charsPerRow: CHARS.length,
      offset: { x: 0, y: CELL_HEIGHT * row },
    });
    scene.cache.bitmapFont.add(keys[row], font);
  }
}
