import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>('../src/rules/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const FORBIDDEN: [string, RegExp][] = [
  ['a Phaser import', /from\s+['"]phaser['"]|import\s*\(\s*['"]phaser['"]/],
  ['window', /\bwindow\./],
  ['document', /\bdocument\./],
  ['globalThis', /\bglobalThis\b/],
  ['localStorage', /\blocalStorage\b/],
  ['Math.random', /Math\.random/],
  ['Date', /\bDate\b/],
  ['performance.now', /\bperformance\./],
];

describe('src/rules is pure', () => {
  it('finds the rule modules', () => {
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(5);
  });

  for (const [path, source] of Object.entries(sources)) {
    it(`${path} uses no Phaser, DOM, Math.random or Date`, () => {
      for (const [name, pattern] of FORBIDDEN) {
        expect(pattern.test(source), `${path} uses ${name}`).toBe(false);
      }
    });

    it(`${path} imports only from src/rules`, () => {
      const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
      for (const target of imports) {
        expect(target, `${path} imports ${target}`).toMatch(/^\.\/[\w-]+$/);
      }
    });
  }
});
