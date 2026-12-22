import type Phaser from 'phaser';
import { balance } from '../rules/balance';
import { TEX } from './textures';

/** Depth of the backdrop: under everything a scene draws. */
const BACKDROP_DEPTH = -10;

/**
 * The dark-space background shared by every full screen. `overscan` draws it that many
 * pixels past each edge, for a camera that shakes.
 */
export function addBackdrop(scene: Phaser.Scene, overscan = 0): Phaser.GameObjects.Image {
  const { width, height } = balance.field;
  return scene.add
    .image(width / 2, height / 2, TEX.backdrop)
    .setDisplaySize(width + overscan * 2, height + overscan * 2)
    .setDepth(BACKDROP_DEPTH);
}
