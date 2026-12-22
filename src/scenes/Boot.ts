import Phaser from 'phaser';
import { loadFonts } from '../view/fonts';
import { createNumberFonts } from '../view/numberFont';
import { generateTextures } from '../view/textures';

/** Draws every texture once and waits for the fonts, then hands over to the Title screen. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    generateTextures(this);

    // A hot reload in dev can destroy the game while the fonts are still loading.
    let gone = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      gone = true;
    });
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      gone = true;
    });

    // Every Text is drawn in whatever font is ready when it is made, so no screen is
    // built until the fonts are in, or have failed.
    void loadFonts().then(() => {
      if (gone) return;
      createNumberFonts(this);
      this.scene.start('Title');
    });
  }
}
