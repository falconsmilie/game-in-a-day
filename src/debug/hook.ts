import Phaser from 'phaser';
import { CRYSTAL_KINDS } from '../rules/crystals';
import { MAX_CRYSTALS } from '../rules/run';
import type { RunScene } from '../scenes/Run';
import { session } from '../session';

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
  /** Milestone 2 fills these in. */
  bank: number;
  levels: Record<string, number>;
  /** Crystals on the field. */
  crystals: number;
  combo: number;
  fps: number;
  bestCombo: number;
  shattered: number;
  ended: boolean;
  renderer: 'webgl' | 'canvas' | 'other';
  /** Where each crystal is, so a test can aim the pointer. */
  field: DebugCrystal[];
}

export interface DebugHook {
  getState(): DebugState;
  setSeed(seed: number): void;
  setTimeScale(scale: number): void;
  startRun(): void;
  endRun(): void;
}

declare global {
  interface Window {
    __plinkplinkboom?: DebugHook;
  }
}

/** Installs `window.__plinkplinkboom` (SPEC section 12) for tests and tuning. */
export function installDebugHook(game: Phaser.Game): void {
  const runScene = (): RunScene | null => {
    const scene = game.scene.getScene('Run') as RunScene | null;
    return scene && game.scene.isActive('Run') ? scene : null;
  };

  const topScene = (): string => {
    const active = game.scene.getScenes(true);
    return active.length > 0 ? active[active.length - 1].scene.key : '';
  };

  const renderer = (): DebugState['renderer'] => {
    if (game.renderer.type === Phaser.WEBGL) return 'webgl';
    if (game.renderer.type === Phaser.CANVAS) return 'canvas';
    return 'other';
  };

  window.__plinkplinkboom = {
    getState() {
      const state = runScene()?.getRunState();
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
        bank: 0,
        levels: {},
        crystals: state?.crystalCount ?? 0,
        combo: state?.combo ?? 0,
        fps: game.loop.actualFps,
        bestCombo: state?.bestCombo ?? 0,
        shattered: state?.shattered ?? 0,
        ended: state?.ended ?? false,
        renderer: renderer(),
        field,
      };
    },

    setSeed(seed) {
      session.seedOverride = seed >>> 0;
    },

    setTimeScale(scale) {
      session.timeScale = Math.max(0, scale);
    },

    startRun() {
      // Starting Run from any scene restarts it; the overlay must not outlive the old run.
      for (const key of ['Title', 'Results', 'Tree', 'Win', 'Pause']) game.scene.stop(key);
      game.scene.start('Run');
    },

    endRun() {
      runScene()?.endRun();
    },
  };
}
