import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { formatNumber } from '../rules/format';
import type { RunSummary } from '../rules/game';
import { fitScene } from '../view/display';
import { css, fonts, palette } from '../view/palette';

/** Longest the shard count-up may take (SPEC section 2). */
const COUNT_UP_MAX_SECONDS = 1.2;
const PANEL_WIDTH = 520;
const PANEL_HEIGHT = 360;

/**
 * Overlay on the frozen field after a run. Space or Enter goes on to the Tree screen at
 * once; any other input only skips the count-up.
 */
export class ResultsScene extends Phaser.Scene {
  // Assigned in create(), which Phaser always runs before update().
  private shardText!: Phaser.GameObjects.Text;
  private total = 0;
  private shown = -1;
  private elapsed = 0;
  private duration = 0;

  constructor() {
    super('Results');
  }

  create(data: RunSummary): void {
    const { width, height } = balance.field;
    const cx = width / 2;
    const cy = height / 2 + 20;

    this.total = data.shards;
    this.shown = -1;
    this.elapsed = 0;
    // Small totals finish sooner; nothing ever takes longer than the cap.
    this.duration = Math.min(COUNT_UP_MAX_SECONDS, 0.3 + data.shards * 0.02);

    this.add
      .rectangle(cx, cy, PANEL_WIDTH, PANEL_HEIGHT, palette.hudStrip, 0.94)
      .setRounded(18)
      .setStrokeStyle(2, palette.accent, 0.8);

    this.add
      .text(cx, cy - 135, 'TIME UP', {
        fontFamily: fonts.heading,
        fontSize: 44,
        fontStyle: 'bold',
        color: css(palette.accent),
      })
      .setOrigin(0.5);

    this.label(cx, cy - 78, 'SHARDS');
    if (data.newBest) {
      this.add
        .text(cx + 170, cy - 38, 'NEW BEST', {
          fontFamily: fonts.heading,
          fontSize: 20,
          fontStyle: 'bold',
          color: css(palette.gold),
        })
        .setOrigin(0.5)
        .setAngle(-8);
    }
    this.shardText = this.add
      .text(cx, cy - 38, '0', {
        fontFamily: fonts.numbers,
        fontSize: 56,
        fontStyle: 'bold',
        color: css(palette.shards),
      })
      .setOrigin(0.5);

    this.label(cx - 120, cy + 28, 'CRYSTALS SHATTERED');
    this.value(cx - 120, cy + 60, formatNumber(data.shattered));
    this.label(cx + 120, cy + 28, 'BEST COMBO');
    this.value(cx + 120, cy + 60, formatNumber(data.bestCombo));

    const again = this.add
      .text(cx, cy + 130, 'SPACE or ENTER for upgrades', {
        fontFamily: fonts.heading,
        fontSize: 24,
        color: css(palette.uiText),
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    again.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, this.toTree, this);

    const keyboard = this.input.keyboard;
    if (keyboard) {
      const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
      keyboard.on(`${keyDown}SPACE`, this.onPrimaryKey, this);
      keyboard.on(`${keyDown}ENTER`, this.onPrimaryKey, this);
      keyboard.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.skipCountUp, this);
    }
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.skipCountUp, this);
    fitScene(this);
  }

  override update(_time: number, deltaMs: number): void {
    this.elapsed += deltaMs / 1000;
    const t = Math.min(this.elapsed / this.duration, 1);
    // Ease-out, so the last few shards tick in slowly.
    const value = Math.floor(this.total * (1 - (1 - t) * (1 - t)));
    if (value !== this.shown) {
      this.shown = value;
      this.shardText.setText(formatNumber(value));
    }
  }

  private label(x: number, y: number, text: string): void {
    this.add
      .text(x, y, text, { fontFamily: fonts.heading, fontSize: 18, color: css(palette.uiText) })
      .setOrigin(0.5)
      .setAlpha(0.7);
  }

  private value(x: number, y: number, text: string): void {
    this.add
      .text(x, y, text, {
        fontFamily: fonts.numbers,
        fontSize: 32,
        fontStyle: 'bold',
        color: css(palette.uiText),
      })
      .setOrigin(0.5);
  }

  private skipCountUp(): void {
    this.elapsed = this.duration;
  }

  private onPrimaryKey(event: KeyboardEvent): void {
    // A key still held from the run must not move on by auto-repeat.
    if (!event.repeat) this.toTree();
  }

  private toTree(): void {
    // The run under this overlay is over and already banked.
    this.scene.stop('Run');
    this.scene.start('Tree');
  }
}
