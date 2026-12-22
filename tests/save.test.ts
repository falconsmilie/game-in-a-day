import { describe, expect, it } from 'vitest';
import { bankRun, type GameState, hasProgress, newGame, resetProgress } from '../src/rules/game';
import { createRun } from '../src/rules/run';
import { parseSave, SAVE_KEY, serialise } from '../src/rules/save';
import { zeroLevels } from '../src/rules/upgrades';

function playedGame(): GameState {
  const game = newGame();
  game.bank = 1234;
  game.levels = { ...zeroLevels(), power: 3, wide: 1 };
  game.stats = {
    runs: 7,
    totalShards: 5000,
    bestCombo: 31,
    bestRun: 900,
    coreBestPercent: 42.5,
    playSeconds: 321.5,
    won: true,
  };
  game.settings = { muted: true, quality: 'low', shake: false };
  return game;
}

describe('new game', () => {
  it('starts empty, with sound on, High quality and shake on', () => {
    const game = newGame();
    expect(game).toMatchObject({ version: 1, bank: 0 });
    expect(game.levels).toEqual(zeroLevels());
    expect(Object.values(game.levels).every((level) => level === 0)).toBe(true);
    expect(game.stats).toEqual({
      runs: 0,
      totalShards: 0,
      bestCombo: 0,
      bestRun: 0,
      coreBestPercent: 0,
      playSeconds: 0,
      won: false,
    });
    expect(game.settings).toEqual({ muted: false, quality: 'high', shake: true });
    expect(hasProgress(game)).toBe(false);
  });

  it('has progress once there is a run, a shard or an upgrade', () => {
    const afterRun = newGame();
    afterRun.stats.runs = 1;
    expect(hasProgress(afterRun)).toBe(true);

    const withShards = newGame();
    withShards.bank = 1;
    expect(hasProgress(withShards)).toBe(true);

    const withUpgrade = newGame();
    withUpgrade.levels.power = 1;
    expect(hasProgress(withUpgrade)).toBe(true);

    // Changing a setting is not progress.
    const muted = newGame();
    muted.settings.muted = true;
    expect(hasProgress(muted)).toBe(false);
  });
});

describe('save', () => {
  it('uses the key from the spec', () => {
    expect(SAVE_KEY).toBe('plinkplinkboom.save.v1');
  });

  it('round-trips every field', () => {
    const game = playedGame();
    expect(parseSave(serialise(game))).toEqual(game);
  });

  it('round-trips a new game', () => {
    expect(parseSave(serialise(newGame()))).toEqual(newGame());
  });

  it('starts a fresh game from a missing save', () => {
    expect(parseSave(null)).toEqual(newGame());
    expect(parseSave(undefined)).toEqual(newGame());
    expect(parseSave('')).toEqual(newGame());
  });

  it('starts a fresh game from a corrupt save without throwing', () => {
    const corrupt = [
      '{',
      'not json at all',
      'null',
      '42',
      '"text"',
      '[]',
      '[1, 2, 3]',
      '{}',
      '{"version":1}',
      '{"version":1,"bank":"lots","levels":{}}',
      '{"version":1,"bank":-5,"levels":{}}',
      '{"version":1,"bank":null,"levels":{}}',
      '{"version":1,"bank":10,"levels":[]}',
      '{"version":1,"bank":10,"levels":"power"}',
      '{"version":1,"bank":10}',
    ];
    for (const text of corrupt) {
      expect(() => parseSave(text), text).not.toThrow();
      expect(parseSave(text), text).toEqual(newGame());
    }
  });

  it('starts a fresh game from an unknown version', () => {
    for (const version of [0, 2, 99, '1', null]) {
      const text = JSON.stringify({ ...playedGame(), version });
      expect(parseSave(text)).toEqual(newGame());
    }
  });

  it('reads levels that are not whole numbers above 0 as level 0', () => {
    const text = JSON.stringify({
      ...newGame(),
      levels: { power: 2, wide: -1, quick: 1.5, value: 'three', magnet: 0, time: null },
    });
    expect(parseSave(text).levels).toEqual({ ...zeroLevels(), power: 2 });
  });

  it('drops unknown upgrades and caps a level at the upgrade maximum', () => {
    const text = JSON.stringify({
      ...newGame(),
      levels: { power: 99, core: 4, laser: 3, wide: 8 },
    });
    expect(parseSave(text).levels).toEqual({ ...zeroLevels(), power: 10, core: 1, wide: 8 });
  });

  it('fills in upgrades the save does not mention', () => {
    const game = parseSave('{"version":1,"bank":5,"levels":{"wide":2}}');
    expect(game.levels).toEqual({ ...zeroLevels(), wide: 2 });
  });

  it('falls back to defaults for missing or bad stats and settings', () => {
    const text = JSON.stringify({
      version: 1,
      bank: 50.9,
      levels: { power: 1 },
      stats: { runs: 3, totalShards: 'many', bestCombo: -4, coreBestPercent: 250 },
      settings: { muted: 'yes', quality: 'ultra' },
    });
    const game = parseSave(text);
    expect(game.bank).toBe(50);
    expect(game.levels).toEqual({ ...zeroLevels(), power: 1 });
    expect(game.stats).toEqual({
      runs: 3,
      totalShards: 0,
      bestCombo: 0,
      bestRun: 0,
      coreBestPercent: 100,
      playSeconds: 0,
      won: false,
    });
    expect(game.settings).toEqual({ muted: false, quality: 'high', shake: true });
  });

  it('keeps the bank and levels when stats and settings are missing', () => {
    const game = parseSave('{"version":1,"bank":77,"levels":{"wide":2}}');
    expect(game).toEqual({ ...newGame(), bank: 77, levels: { ...zeroLevels(), wide: 2 } });
  });
});

describe('reset progress', () => {
  it('wipes the bank, upgrades and stats and keeps the settings', () => {
    const game = playedGame();
    resetProgress(game);
    expect(game).toEqual({
      ...newGame(),
      settings: { muted: true, quality: 'low', shake: false },
    });
    expect(hasProgress(game)).toBe(false);
  });
});

describe('banking a run', () => {
  function finishedRun(shards: number, bestCombo: number, shattered: number) {
    const run = createRun(1);
    run.shards = shards;
    run.bestCombo = bestCombo;
    run.shattered = shattered;
    run.ended = true;
    return run;
  }

  it('floors the run total into the bank and updates the stats', () => {
    const game = newGame();
    const summary = bankRun(game, finishedRun(41.9, 12, 30));
    expect(summary).toEqual({
      shards: 41,
      shattered: 30,
      bestCombo: 12,
      newBest: false,
      coreBroken: false,
    });
    expect(game.bank).toBe(41);
    expect(game.stats).toMatchObject({ runs: 1, totalShards: 41, bestRun: 41, bestCombo: 12 });
  });

  it('adds to what is already there and keeps the best values', () => {
    const game = newGame();
    bankRun(game, finishedRun(100, 20, 50));
    game.bank -= 60;
    bankRun(game, finishedRun(70.5, 9, 40));
    expect(game.bank).toBe(110);
    expect(game.stats).toMatchObject({ runs: 2, totalShards: 170, bestRun: 100, bestCombo: 20 });
  });

  it('flags a new best run, but never the first run', () => {
    const game = newGame();
    expect(bankRun(game, finishedRun(50, 1, 1)).newBest).toBe(false);
    expect(bankRun(game, finishedRun(50, 1, 1)).newBest).toBe(false);
    expect(bankRun(game, finishedRun(51, 1, 1)).newBest).toBe(true);
    expect(bankRun(game, finishedRun(20, 1, 1)).newBest).toBe(false);
  });
});
