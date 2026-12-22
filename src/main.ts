import Phaser from 'phaser';
import { BootScene } from './scenes/Boot';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  backgroundColor: '#0b0d1a',
  banner: false,
  scale: {
    parent: 'game',
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1280,
    height: 720,
  },
  scene: [BootScene],
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => game.destroy(true));
}
