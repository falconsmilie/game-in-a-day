import Phaser from 'phaser';
import { audioStatus } from '../audio/sfx';
import { CRYSTAL_KINDS } from '../rules/crystals';
import { MAX_CRYSTALS } from '../rules/run';
import { isUpgradeId, upgradeDef } from '../rules/upgrades';
import type { RunScene } from '../scenes/Run';
import type { TreeScene } from '../scenes/Tree';
import { session } from '../session';
import { game, saveGame } from '../store';
import { renderScale } from '../view/display';

export interface DebugCrystal {
  x: number;
  y: number;
  kind: string;
  hp: number;
}

export interface DebugState {
  /** Key of the topmost running scene. */
  scene: string;
  timeLeft: number;
  runShards: number;
  bank: number;
  /** Upgrade levels by id. */
  levels: Record<string, number>;
  /** Crystals on the field, the Core included. */
  crystals: number;
  combo: number;
  fps: number;
  bestCombo: number;
  shattered: number;
  ended: boolean;
  renderer: 'webgl' | 'canvas' | 'other';
  /** Canvas pixels per game pixel. */
  renderScale: number;
  quality: 'high' | 'low';
  /** True while the bloom pass is drawing: a run on WebGL at High quality. */
  bloom: boolean;
  /** Whether the sounds are built (after the first click), and how many have been started. */
  audio: { ready: boolean; played: number };
  muted: boolean;
  /** Live particles and damage numbers in the run, to check the SPEC 13 caps. */
  particles: number;
  damageNumbers: number;
  /** Screen shakes started in this run. Stays at 0 with the Screen shake setting off. */
  shakes: number;
  /** Loose shard pieces on the field. */
  pieces: number;
  /** True once the game has switched itself to Low quality in this visit. */
  autoLow: boolean;
  /** The notice under the HUD strip right now, or an empty string. */
  notice: string;
  /** Where each crystal is, so a test can aim the pointer. */
  field: DebugCrystal[];
}

export interface DebugHook {
  getState(): DebugState;
  setSeed(seed: number): void;
  /** Adds shards to the bank. */
  grant(shards: number): void;
  /** Sets an upgrade level, kept between 0 and the upgrade's maximum. */
  setLevel(id: string, level: number): void;
  setTimeScale(scale: number): void;
  startRun(): void;
  endRun(): void;
  /**
   * Starts the worst-case scene of SPEC section 13: every upgrade at its maximum, 54
   * crystals, 400 shard pieces and 600 particles, held until `worstCase(false)` or
   * `startRun()`. Nothing from it is banked or saved.
   */
  worstCase(on?: boolean): void;
  /** Turns the automatic switch to Low quality off or back on. */
  setAutoQuality(on: boolean): void;
}

declare global {
  interface Window {
    __plinkplinkboom?: DebugHook;
  }
}

/** Installs `window.__plinkplinkboom` (SPEC section 12) for tests and tuning. */
export function installDebugHook(phaser: Phaser.Game): void {
  // The smoke tests draw in software, far under 45 fps, and need Quality to stay put.
  if (new URLSearchParams(window.location.search).get('autoquality') === 'off') {
    session.autoQuality = false;
  }

  const startRun = (): void => {
    // Starting Run from any scene restarts it; the overlay must not outlive the old run.
    for (const key of ['Title', 'Results', 'Tree', 'Win', 'Pause']) phaser.scene.stop(key);
    phaser.scene.start('Run');
  };

  /** The Run scene while a run exists: running, or paused under the pause overlay. */
  const runScene = (): RunScene | null => {
    const scene = phaser.scene.getScene('Run') as RunScene | null;
    const live = phaser.scene.isActive('Run') || phaser.scene.isPaused('Run');
    return scene && live ? scene : null;
  };

  const topScene = (): string => {
    const active = phaser.scene.getScenes(true);
    return active.length > 0 ? active[active.length - 1].scene.key : '';
  };

  const renderer = (): DebugState['renderer'] => {
    if (phaser.renderer.type === Phaser.WEBGL) return 'webgl';
    if (phaser.renderer.type === Phaser.CANVAS) return 'canvas';
    return 'other';
  };

  /** Saves a change made through the hook and shows it wherever the game is right now. */
  const applyChange = (): void => {
    saveGame();
    if (phaser.scene.isActive('Tree')) (phaser.scene.getScene('Tree') as TreeScene).refresh();
    // A live run picks new levels up at once; a level that adds the Core waits for the
    // next run, because the Core is placed when a run is created.
    runScene()?.refreshStats();
  };

  window.__plinkplinkboom = {
    getState() {
      const run = runScene();
      const state = run?.getRunState();
      const view = run?.getViewCounts();
      const field: DebugCrystal[] = [];
      if (state) {
        for (let i = 0; i < MAX_CRYSTALS; i++) {
          const c = state.crystals[i];
          if (c.active) field.push({ x: c.x, y: c.y, kind: CRYSTAL_KINDS[c.kind].id, hp: c.hp });
        }
      }
      return {
        scene: topScene(),
        timeLeft: state?.timeLeft ?? 0,
        runShards: state?.shards ?? 0,
        bank: game.bank,
        levels: { ...game.levels },
        crystals: state?.crystalCount ?? 0,
        combo: state?.combo ?? 0,
        fps: phaser.loop.actualFps,
        bestCombo: state?.bestCombo ?? 0,
        shattered: state?.shattered ?? 0,
        ended: state?.ended ?? false,
        renderer: renderer(),
        renderScale: renderScale(),
        quality: game.settings.quality,
        bloom: run?.isBloomOn() ?? false,
        audio: audioStatus(),
        muted: game.settings.muted,
        particles: view?.particles ?? 0,
        damageNumbers: view?.damageNumbers ?? 0,
        shakes: view?.shakes ?? 0,
        pieces: state?.pieceCount ?? 0,
        autoLow: session.autoLowDone,
        notice: view?.notice ?? '',
        field,
      };
    },

    setSeed(seed) {
      session.seedOverride = seed >>> 0;
    },

    grant(shards) {
      if (!Number.isFinite(shards)) return;
      game.bank = Math.max(0, Math.floor(game.bank + shards));
      applyChange();
    },

    setLevel(id, level) {
      if (!isUpgradeId(id) || !Number.isFinite(level)) return;
      game.levels[id] = Phaser.Math.Clamp(Math.floor(level), 0, upgradeDef(id).maxLevel);
      applyChange();
    },

    setTimeScale(scale) {
      session.timeScale = Math.max(0, scale);
    },

    startRun() {
      session.worstCase = false;
      startRun();
    },

    endRun() {
      runScene()?.endRun();
    },

    worstCase(on = true) {
      session.worstCase = on;
      startRun();
    },

    setAutoQuality(on) {
      session.autoQuality = on;
    },
  };
}
