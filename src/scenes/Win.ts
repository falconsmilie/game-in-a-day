import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { formatNumber } from '../rules/format';
import { game, resetProgress } from '../store';
import { fitScene } from '../view/display';
import { css, fonts, palette } from '../view/palette';
import { addBackdrop } from '../view/ui';

/** "New game" asks again, and the second click has to come within this long. */
const CONFIRM_SECONDS = 4;

/** 754 seconds -> "12:34". */
function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Shown when the Core breaks: time to win, runs, total shards and best combo, then
 * "Keep playing" or "New game" (SPEC section 2).
 */
export class WinScene extends Phaser.Scene {
  // Assigned in create(), which Phaser always runs before update().
  private newGameText!: Phaser.GameObjects.Text;
  private confirmLeft = 0;

  constructor() {
    super('Win');
  }

  create(): void {
    const { width, height } = balance.field;
    const stats = game.stats;
    this.confirmLeft = 0;
    this.input.setDefaultCursor('default');
    addBackdrop(this);

    this.add
      .text(width / 2, 130, 'THE CORE IS BROKEN', {
        fontFamily: fonts.heading,
        fontSize: 68,
        fontStyle: 'bold',
        color: css(palette.accent),
      })
      .setOrigin(0.5);
    this.add
      .text(width / 2, 196, 'You win.', {
        fontFamily: fonts.heading,
        fontSize: 28,
        color: css(palette.uiText),
      })
      .setOrigin(0.5);

    const columns = [width / 2 - 360, width / 2 - 120, width / 2 + 120, width / 2 + 360];
    this.stat(columns[0], 'TIME TO WIN', clock(stats.playSeconds));
    this.stat(columns[1], 'RUNS', formatNumber(stats.runs));
    this.stat(columns[2], 'TOTAL SHARDS', formatNumber(stats.totalShards));
    this.stat(columns[3], 'BEST COMBO', formatNumber(stats.bestCombo));

    const keep = this.button(width / 2 - 170, height - 170, 'KEEP PLAYING', palette.accent);
    keep.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, this.keepPlaying, this);
    this.add
      .text(width / 2 - 170, height - 124, 'SPACE or ENTER', {
        fontFamily: fonts.heading,
        fontSize: 14,
        color: css(palette.uiText),
      })
      .setOrigin(0.5)
      .setAlpha(0.6);

    this.newGameText = this.button(width / 2 + 170, height - 170, 'NEW GAME', palette.uiText);
    this.newGameText.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, this.onNewGame, this);

    const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
    this.input.keyboard?.on(`${keyDown}SPACE`, this.onPrimaryKey, this);
    this.input.keyboard?.on(`${keyDown}ENTER`, this.onPrimaryKey, this);
    fitScene(this);
  }

  override update(_time: number, deltaMs: number): void {
    if (this.confirmLeft <= 0) return;
    this.confirmLeft -= deltaMs / 1000;
    if (this.confirmLeft <= 0) {
      this.newGameText.setText('NEW GAME').setColor(css(palette.uiText));
    }
  }

  private stat(x: number, label: string, value: string): void {
    const y = balance.field.height / 2;
    this.add
      .text(x, y - 30, label, {
        fontFamily: fonts.heading,
        fontSize: 20,
        color: css(palette.uiText),
      })
      .setOrigin(0.5)
      .setAlpha(0.7);
    this.add
      .text(x, y + 14, value, {
        fontFamily: fonts.numbers,
        fontSize: 44,
        fontStyle: 'bold',
        color: css(palette.shards),
      })
      .setOrigin(0.5);
  }

  private button(x: number, y: number, label: string, color: number): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, label, {
        fontFamily: fonts.heading,
        fontSize: 30,
        fontStyle: 'bold',
        color: css(color),
        fixedWidth: 300,
        align: 'center',
        backgroundColor: css(palette.panel),
      })
      .setOrigin(0.5)
      .setPadding(0, 14)
      .setInteractive({ useHandCursor: true });
  }

  private keepPlaying(): void {
    this.scene.start('Tree');
  }

  /** The first click asks; the second, within a few seconds, wipes the save. */
  private onNewGame(): void {
    if (this.confirmLeft <= 0) {
      this.confirmLeft = CONFIRM_SECONDS;
      this.newGameText.setText('CLICK AGAIN TO WIPE').setColor(css(palette.warning));
      return;
    }
    resetProgress();
    this.scene.start('Title');
  }

  private onPrimaryKey(event: KeyboardEvent): void {
    // The primary key is the choice that cannot lose anything.
    if (!event.repeat) this.keepPlaying();
  }
}
