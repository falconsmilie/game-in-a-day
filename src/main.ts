import Phaser from 'phaser';
import { installDebugHook } from './debug/hook';
import { balance } from './rules/balance';
import { BootScene } from './scenes/Boot';
import { PauseScene } from './scenes/Pause';
import { ResultsScene } from './scenes/Results';
import { RunScene } from './scenes/Run';
import { TitleScene } from './scenes/Title';
import { TreeScene } from './scenes/Tree';
import { WinScene } from './scenes/Win';
import { initRenderScale, installDisplay } from './view/display';

// The layout is 1280x720. The canvas is that times the render scale, which follows the
// window size and the Quality setting (SPEC section 3).
const startScale = initRenderScale();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  backgroundColor: '#0b0d1a',
  banner: false,
  // Text sits on whole pixels. Half-pixel positions blur it, and the blur gets worse
  // when the browser stretches the canvas to a larger window.
  render: { roundPixels: true },
  // The sounds are ZzFX buffers played by src/audio/sfx.ts. Without this, Phaser makes an
  // AudioContext of its own at boot, which a browser blocks and warns about.
  audio: { noAudio: true },
  scale: {
    parent: 'game',
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: balance.field.width * startScale,
    height: balance.field.height * startScale,
  },
  // Later scenes draw on top, so the overlays come after the scenes they cover.
  scene: [BootScene, TitleScene, RunScene, ResultsScene, TreeScene, WinScene, PauseScene],
});

installDisplay(game);

// The debug hook is always on in dev, and in a production build only with ?debug=1.
if (import.meta.env.DEV || new URLSearchParams(window.location.search).get('debug') === '1') {
  installDebugHook(game);
}

// The tuning panel is dev only. The dynamic import keeps Tweakpane out of the
// production bundle: this whole branch is removed when DEV is false.
if (import.meta.env.DEV) {
  void import('./debug/tuningPanel').then(({ installTuningPanel }) => {
    installTuningPanel({
      onChange: () => {
        if (game.scene.isActive('Run')) (game.scene.getScene('Run') as RunScene).refreshStats();
      },
      restartRun: () => window.__plinkplinkboom?.startRun(),
    });
  });
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => game.destroy(true));
}
