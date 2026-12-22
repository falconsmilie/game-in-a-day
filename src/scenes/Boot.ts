import Phaser from 'phaser';
import { unlockAudio } from '../audio/sfx';
import { css, fonts, palette } from '../view/palette';
import { generateTextures } from '../view/textures';

/**
 * Draws every texture, then waits for one click or key press. Milestone 1 has no Title
 * scene yet, and the browser needs a user gesture before audio may start.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    generateTextures(this);

    const { width, height } = this.scale;
    this.add
      .text(width / 2, height / 2 - 40, 'PLINK, PLINK, BOOM', {
        fontFamily: fonts.heading,
        fontSize: 72,
        fontStyle: 'bold',
        color: css(palette.accent),
      })
      .setOrigin(0.5);
    this.add
      .text(width / 2, height / 2 + 50, 'Click to start', {
        fontFamily: fonts.heading,
        fontSize: 32,
        color: css(palette.uiText),
      })
      .setOrigin(0.5);

    const start = () => {
      // This runs inside the click or key press, which is what lets audio start.
      void unlockAudio();
      this.scene.start('Run');
    };
    this.input.once(Phaser.Input.Events.POINTER_UP, start);
    this.input.keyboard?.once(`${Phaser.Input.Keyboard.Events.KEY_DOWN}SPACE`, start);
    this.input.keyboard?.once(`${Phaser.Input.Keyboard.Events.KEY_DOWN}ENTER`, start);
  }
}
