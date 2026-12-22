import { describe, expect, it } from 'vitest';
import { formatNumber } from '../src/rules/format';

describe('formatNumber', () => {
  it('leaves numbers under 1000 alone', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(7)).toBe('7');
    expect(formatNumber(999)).toBe('999');
  });

  it('floors fractions', () => {
    expect(formatNumber(41.99)).toBe('41');
    expect(formatNumber(999.9)).toBe('999');
  });

  it('uses compact suffixes with three significant digits', () => {
    expect(formatNumber(1000)).toBe('1.00k');
    expect(formatNumber(1234)).toBe('1.23k');
    expect(formatNumber(12345)).toBe('12.3k');
    expect(formatNumber(123456)).toBe('123k');
    expect(formatNumber(1234567)).toBe('1.23M');
    expect(formatNumber(600000)).toBe('600k');
    expect(formatNumber(2_500_000_000)).toBe('2.50B');
    expect(formatNumber(3_210_000_000_000)).toBe('3.21T');
  });

  it('rounds down and never overstates', () => {
    expect(formatNumber(1999)).toBe('1.99k');
    expect(formatNumber(999_999)).toBe('999k');
    expect(formatNumber(1150)).toBe('1.15k');
  });

  it('never shows a negative number', () => {
    expect(formatNumber(-5)).toBe('0');
  });
});
