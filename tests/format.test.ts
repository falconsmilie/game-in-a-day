import { describe, expect, it } from 'vitest';
import { formatClock, formatDamage, formatNumber } from '../src/rules/format';

describe('formatClock', () => {
  it('shows minutes and seconds under an hour', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(65.9)).toBe('1:05');
    expect(formatClock(754)).toBe('12:34');
    expect(formatClock(3599)).toBe('59:59');
  });

  it('adds the hours from one hour on', () => {
    expect(formatClock(3600)).toBe('1:00:00');
    expect(formatClock(3723)).toBe('1:02:03');
    expect(formatClock(36_000)).toBe('10:00:00');
  });

  it('never shows a negative time', () => {
    expect(formatClock(-3)).toBe('0:00');
  });
});

describe('formatDamage', () => {
  it('keeps one decimal for small hits and drops a trailing zero', () => {
    expect(formatDamage(0.5)).toBe('0.5');
    expect(formatDamage(0.2)).toBe('0.2');
    expect(formatDamage(1)).toBe('1');
    expect(formatDamage(3)).toBe('3');
    expect(formatDamage(7.56)).toBe('7.5');
    expect(formatDamage(0.3)).toBe('0.3');
  });

  it('shows whole numbers from 10 and compact numbers from 1000', () => {
    expect(formatDamage(12.7)).toBe('12');
    expect(formatDamage(999.9)).toBe('999');
    expect(formatDamage(1234)).toBe('1.23k');
    expect(formatDamage(75000)).toBe('75.0k');
  });

  it('never shows a negative or broken number', () => {
    expect(formatDamage(0)).toBe('0');
    expect(formatDamage(-4)).toBe('0');
    expect(formatDamage(Number.NaN)).toBe('0');
  });
});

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
