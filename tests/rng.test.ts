import { describe, expect, it } from 'vitest';
import { createRng, nextFloat, nextInt, nextRange, seedRng } from '../src/rules/rng';

describe('rng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 100; i++) expect(nextFloat(a)).toBe(nextFloat(b));
  });

  it('gives a different sequence for a different seed', () => {
    const a = createRng(1);
    const b = createRng(2);
    const same = Array.from({ length: 20 }, () => nextFloat(a) === nextFloat(b));
    expect(same.every(Boolean)).toBe(false);
  });

  it('stays in [0, 1) and is roughly uniform', () => {
    const rng = createRng(7);
    let sum = 0;
    for (let i = 0; i < 10000; i++) {
      const v = nextFloat(rng);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 10000).toBeCloseTo(0.5, 1);
  });

  it('restarts the sequence when reseeded', () => {
    const rng = createRng(9);
    const first = nextFloat(rng);
    nextFloat(rng);
    seedRng(rng, 9);
    expect(nextFloat(rng)).toBe(first);
  });

  it('keeps ranges and integers inside their bounds', () => {
    const rng = createRng(3);
    for (let i = 0; i < 1000; i++) {
      const r = nextRange(rng, 10, 20);
      expect(r).toBeGreaterThanOrEqual(10);
      expect(r).toBeLessThan(20);
      const n = nextInt(rng, 6);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(6);
    }
  });
});
