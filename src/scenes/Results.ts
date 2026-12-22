import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { formatNumber } from '../rules/format';
import type { RunSummary } from '../rules/game';
import { fitScene } from '../view/display';
import { palette } from '../view/palette';
import { SPRITE_SCALE, TEX } from '../view/textures';
import { addButton, addPanel, bindMuteKey, textStyle, withGlow } from '../view/ui';

/** Longest the shard count-up may take (SPEC section 2). */
const COUNT_UP_MAX_SECONDS = 1.2;
const PANEL_WIDTH = 540;
const PANEL_HEIGHT = 400;

/**
 * Overlay on the frozen field after a run. Space or Enter goes on to the Tree screen at
 * once; any other input only skips the count-up.
 */
export class ResultsScene extends Phaser.Scene {
  // Assigned in create(), which Phaser always runs before update().
  private shardText!: Phaser.GameObjects.Text;
  private shardIcon!: Phaser.GameObjects.Image;
  private total = 0;
  private shown = '';
  private shownValue = -1;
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
    this.shown = '';
    this.shownValue = -1;
    this.elapsed = 0;
    // Small totals finish sooner; nothing ever takes longer than the cap.
    this.duration = Math.min(COUNT_UP_MAX_SECONDS, 0.3 + data.shards * 0.02);
    this.input.setDefaultCursor('default');

    addPanel(this, cx, cy, PANEL_WIDTH, PANEL_HEIGHT);
    this.add
      .text(cx, cy - 150, 'TIME UP', withGlow(textStyle.heading(46), palette.accent, 16))
      .setOrigin(0.5);

    this.label(cx, cy - 102, 'SHARDS BANKED');
    this.shardText = this.add
      .text(cx, cy - 58, '0', textStyle.number(60, palette.shards))
      .setOrigin(0.5);
    this.shardIcon = this.add.image(cx, cy - 58, TEX.shard).setScale(2.2 * SPRITE_SCALE);
    if (data.newBest) {
      this.add
        .text(cx + 178, cy - 104, 'NEW BEST', textStyle.heading(20, palette.gold))
        .setOrigin(0.5)
        .setAngle(-8);
    }

    this.add.rectangle(cx, cy - 8, PANEL_WIDTH - 80, 1, palette.accent, 0.25);
    this.label(cx - 125, cy + 20, 'CRYSTALS SHATTERED');
    this.value(cx - 125, cy + 54, formatNumber(data.shattered));
    this.label(cx + 125, cy + 20, 'BEST COMBO');
    this.value(cx + 125, cy + 54, formatNumber(data.bestCombo));

    addButton(this, cx, cy + 138, 'UPGRADES', {
      width: 280,
      height: 64,
      fontSize: 30,
      hint: 'SPACE or ENTER',
      primary: true,
      onClick: () => this.toTree(),
    });

    const keyboard = this.input.keyboard;
    if (keyboard) {
      const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
      keyboard.on(`${keyDown}SPACE`, this.onPrimaryKey, this);
      keyboard.on(`${keyDown}ENTER`, this.onPrimaryKey, this);
      keyboard.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.skipCountUp, this);
    }
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.skipCountUp, this);
    // The mute button in the HUD strip under this overlay shows the new setting.
    bindMuteKey(this);
    fitScene(this);
  }

  override update(_time: number, deltaMs: number): void {
    this.elapsed += deltaMs / 1000;
    const t = Math.min(this.elapsed / this.duration, 1);
    // Ease-out, so the last few shards tick in slowly.
    const value = Math.floor(this.total * (1 - (1 - t) * (1 - t)));
    if (value === this.shownValue) return;
    this.shownValue = value;
    const text = formatNumber(value);
    if (text !== this.shown) {
      this.shown = text;
      this.shardText.setText(text);
      // The icon stays just left of the number as the number gets wider.
      this.shardIcon.setX(this.shardText.x - this.shardText.width / 2 - 26);
    }
  }

  private label(x: number, y: number, text: string): void {
    this.add.text(x, y, text, textStyle.label(17)).setOrigin(0.5).setAlpha(0.7);
  }

  private value(x: number, y: number, text: string): void {
    this.add.text(x, y, text, textStyle.number(32)).setOrigin(0.5);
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
