import { describe, expect, it } from 'vitest';
import { tunedValues } from '../src/debug/tuned';
import { balance } from '../src/rules/balance';

/** Every leaf of `value`, as a dotted path and its number. */
function leaves(value: unknown, path: string, out: [string, unknown][]): [string, unknown][] {
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) leaves(child, `${path}.${key}`, out);
  } else {
    out.push([path, value]);
  }
  return out;
}

function read(root: unknown, path: string): unknown {
  let at = root;
  for (const key of path.split('.').slice(1)) at = (at as Record<string, unknown>)[key];
  return at;
}

describe('the "Copy as JSON" values of the tuning panel', () => {
  it('have the shape of balance, so they can be pasted back as defaults', () => {
    const copied = leaves(tunedValues(), 'balance', []);
    expect(copied.length).toBeGreaterThan(40);
    for (const [path, value] of copied) {
      expect(typeof value, path).toBe('number');
      expect(read(balance, path), path).toBe(value);
    }
  });

  it('hold every feel value: shake, particles, timings, bloom and volumes', () => {
    expect(tunedValues().feel).toEqual(balance.feel);
  });

  it('are a copy: changing them does not change the game', () => {
    const copied = tunedValues();
    copied.feel.shatterShake += 1;
    copied.feel.volumes.hit += 0.1;
    expect(balance.feel.shatterShake).not.toBe(copied.feel.shatterShake);
    expect(balance.feel.volumes.hit).not.toBe(copied.feel.volumes.hit);
  });

  it('survive a trip through JSON', () => {
    expect(JSON.parse(JSON.stringify(tunedValues()))).toEqual(tunedValues());
  });
});
