import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { game as saved } from '../store';
import { renderScaleFor } from './renderScale';

let scale = 1;

/**
 * Canvas pixels per game pixel right now. Scenes lay out on 1280x720 (`balance.field`) and
 * their cameras zoom by this, so `this.scale.width` is the canvas width, not the layout
 * width, and a pointer position has to be divided by this to get a game position.
 */
export function renderScale(): number {
  return scale;
}

/** Picks the render scale for the window as it is at page load, before the game exists. */
export function initRenderScale(): number {
  scale = renderScaleFor(
    window.innerWidth,
    window.innerHeight,
    window.devicePixelRatio,
    saved.settings.quality,
  );
  return scale;
}

/** Text is drawn into its own texture; this makes that texture match the canvas pixels. */
function sharpenText(list: Phaser.GameObjects.GameObject[]): void {
  for (const child of list) {
    if (child instanceof Phaser.GameObjects.Text) {
      if (child.style.resolution !== scale) child.setResolution(scale);
      // The camera only snaps to whole pixels at a whole-number zoom; this snaps the text
      // itself at any zoom, so a label never lands between two canvas pixels.
      child.setVertexRoundMode('fullAuto');
    } else if (
      child instanceof Phaser.GameObjects.Layer ||
      child instanceof Phaser.GameObjects.Container
    ) {
      sharpenText(child.list);
    }
  }
}

/**
 * Makes a scene draw its 1280x720 layout across the whole canvas, whatever the render
 * scale. Call it at the end of `create`, after every camera and every text exists. Text
 * made later needs another call.
 */
export function fitScene(scene: Phaser.Scene): void {
  for (const camera of scene.cameras.cameras) {
    // Zooming from the top left keeps game position (0, 0) in the canvas corner.
    camera.setOrigin(0, 0).setZoom(scale);
  }
  sharpenText(scene.children.list);
}

/**
 * Re-reads the window and the Quality setting. When the render scale changes, the canvas
 * is resized and every live scene is fitted again. Safe to call at any time.
 */
export function updateRenderScale(game: Phaser.Game): void {
  const parent = game.scale.parentSize;
  const next = renderScaleFor(
    parent.width,
    parent.height,
    window.devicePixelRatio,
    saved.settings.quality,
  );
  if (next === scale) return;
  scale = next;
  // This emits RESIZE again; by then the scale matches and the call above returns.
  game.scale.setGameSize(balance.field.width * next, balance.field.height * next);
  for (const scene of game.scene.scenes) {
    const status = scene.sys.getStatus();
    if (status >= Phaser.Scenes.RUNNING && status <= Phaser.Scenes.SLEEPING) fitScene(scene);
  }
}

/** Keeps the render scale right as the window changes size. Call once, after `new Game`. */
export function installDisplay(game: Phaser.Game): void {
  game.scale.on(Phaser.Scale.Events.RESIZE, () => updateRenderScale(game));
}
