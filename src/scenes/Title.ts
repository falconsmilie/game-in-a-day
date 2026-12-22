import Phaser from 'phaser';
import { unlockAudio } from '../audio/sfx';
import { balance } from '../rules/balance';
import { formatNumber } from '../rules/format';
import { hasProgress } from '../rules/game';
import { game, resetProgress } from '../store';
import { fitScene } from '../view/display';
import { css, fonts, palette } from '../view/palette';
import { addBackdrop } from '../view/ui';

/** "Reset progress" asks again, and the second click has to come within this long. */
const CONFIRM_SECONDS = 4;

/**
 * Name and "Click to start". The click is also the user gesture that lets audio start.
 * With a save, it leads to the Tree screen instead of a first run.
 */
export class TitleScene extends Phaser.Scene {
  private resetText: Phaser.GameObjects.Text | null = null;
  private confirmLeft = 0;

  constructor() {
    super('Title');
  }

  create(): void {
    const { width, height } = balance.field;
    const saved = hasProgress(game);
    this.resetText = null;
    this.confirmLeft = 0;
    this.input.setDefaultCursor('default');
    addBackdrop(this);

    this.add
      .text(width / 2, height / 2 - 60, 'PLINK, PLINK, BOOM', {
        fontFamily: fonts.heading,
        fontSize: 72,
        fontStyle: 'bold',
        color: css(palette.accent),
      })
      .setOrigin(0.5);
    this.add
      .text(width / 2, height / 2 + 30, saved ? 'Click to continue' : 'Click to start', {
        fontFamily: fonts.heading,
        fontSize: 32,
        color: css(palette.uiText),
      })
      .setOrigin(0.5);

    if (saved) {
      const runs = game.stats.runs;
      this.add
        .text(
          width / 2,
          height / 2 + 76,
          `${runs} ${runs === 1 ? 'run' : 'runs'} played, ${formatNumber(game.bank)} shards banked`,
          { fontFamily: fonts.heading, fontSize: 20, color: css(palette.shards) },
        )
        .setOrigin(0.5)
        .setAlpha(0.8);

      this.resetText = this.add
        .text(width / 2, height - 60, 'Reset progress', {
          fontFamily: fonts.heading,
          fontSize: 20,
          color: css(palette.uiText),
        })
        .setOrigin(0.5)
        .setAlpha(0.6)
        .setPadding(16, 10)
        .setInteractive({ useHandCursor: true });
      this.resetText.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, this.onReset, this);
    }

    this.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
    const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
    this.input.keyboard?.on(`${keyDown}SPACE`, this.onPrimaryKey, this);
    this.input.keyboard?.on(`${keyDown}ENTER`, this.onPrimaryKey, this);
    fitScene(this);
  }

  override update(_time: number, deltaMs: number): void {
    if (this.confirmLeft <= 0) return;
    this.confirmLeft -= deltaMs / 1000;
    if (this.confirmLeft <= 0) this.showResetLabel(false);
  }

  private showResetLabel(confirming: boolean): void {
    this.resetText
      ?.setText(confirming ? 'Click again to wipe your save' : 'Reset progress')
      .setColor(css(confirming ? palette.warning : palette.uiText))
      .setAlpha(confirming ? 1 : 0.6);
  }

  private onReset(): void {
    if (this.confirmLeft > 0) {
      resetProgress();
      this.scene.restart();
      return;
    }
    this.confirmLeft = CONFIRM_SECONDS;
    this.showResetLabel(true);
  }

  private onPointerUp(_pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    // A click on "Reset progress" is not a click to start.
    if (over.length === 0) this.begin();
  }

  private onPrimaryKey(event: KeyboardEvent): void {
    if (!event.repeat) this.begin();
  }

  private begin(): void {
    // This runs inside the click or key press, which is what lets audio start.
    void unlockAudio();
    this.scene.start(hasProgress(game) ? 'Tree' : 'Run');
  }
}
