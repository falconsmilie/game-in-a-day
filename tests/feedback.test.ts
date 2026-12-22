import { describe, expect, it } from 'vitest';
import { CRYSTAL_KINDS, kindIndex } from '../src/rules/crystals';
import { showsDamageNumber } from '../src/view/feedback';

const hpOf = (id: string) => CRYSTAL_KINDS[kindIndex(id)].hp;

describe('which hits show a damage number', () => {
  it('shows a hit of 10% or more of the max HP', () => {
    // One damage is a third of a Common.
    expect(showsDamageNumber(1, hpOf('common'), false)).toBe(true);
    // Two damage is 14% of a Dense.
    expect(showsDamageNumber(2, hpOf('dense'), false)).toBe(true);
    expect(showsDamageNumber(5000, hpOf('core'), false)).toBe(true);
  });

  it('hides a hit under 10% of the max HP', () => {
    // One damage is 7% of a Dense.
    expect(showsDamageNumber(1, hpOf('dense'), false)).toBe(false);
    expect(showsDamageNumber(5, hpOf('amethyst'), false)).toBe(false);
    expect(showsDamageNumber(4999, hpOf('core'), false)).toBe(false);
  });

  it('always shows a crit, however small', () => {
    expect(showsDamageNumber(1, hpOf('dense'), true)).toBe(true);
    expect(showsDamageNumber(0.5, hpOf('core'), true)).toBe(true);
  });
});
