import Phaser from 'phaser';
import { createNumberFonts } from '../view/numberFont';
import { generateTextures } from '../view/textures';

/** Draws every texture once, then hands over to the Title screen. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    generateTextures(this);
    createNumberFonts(this);
    this.scene.start('Title');
  }
}
