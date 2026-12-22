import { describe, expect, it } from 'vitest';
import { CRYSTAL_KINDS, kindIndex } from '../src/rules/crystals';
import { css, palette } from '../src/view/palette';

const colorOf = (id: string) => css(CRYSTAL_KINDS[kindIndex(id)].color);

describe('the palette of SPEC section 7', () => {
  it('has the interface colours', () => {
    expect(css(palette.background)).toBe('#0b0d1a');
    expect(css(palette.accent)).toBe('#7df9ff');
    expect(css(palette.shards)).toBe('#a8fff0');
    expect(css(palette.uiText)).toBe('#e8ecff');
    expect(css(palette.warning)).toBe('#ff5a5a');
  });

  it('has the crystal colours', () => {
    expect(colorOf('common')).toBe('#5ad1ff');
    expect(colorOf('dense')).toBe('#4f7cff');
    expect(colorOf('volatile')).toBe('#ff6b4a');
    expect(colorOf('gilded')).toBe('#ffd34d');
    expect(colorOf('amethyst')).toBe('#b57bff');
    expect(colorOf('ruby')).toBe('#ff4d7a');
    expect(colorOf('prism')).toBe('#ffffff');
  });

  it('cycles the hue of the Prism and of nothing else', () => {
    const shimmering = CRYSTAL_KINDS.filter((kind) => kind.shimmer).map((kind) => kind.id);
    expect(shimmering).toEqual(['prism']);
  });

  it('writes a colour as a six-digit CSS string', () => {
    expect(css(0x0000ff)).toBe('#0000ff');
    expect(css(0)).toBe('#000000');
  });
});
