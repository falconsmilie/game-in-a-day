import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS, kindIndex } from '../rules/crystals';
import { formatNumber } from '../rules/format';
import { game, resetProgress } from '../store';
import { fitScene } from '../view/display';
import { palette } from '../view/palette';
import { GLOW_SIZE, SPRITE_SCALE, TEX } from '../view/textures';
import {
  addBackdrop,
  addButton,
  addKeyHint,
  addPanel,
  type Button,
  textStyle,
  withGlow,
} from '../view/ui';

/** "New game" asks again, and the second click has to come within this long. */
const CONFIRM_SECONDS = 4;
const HEADING_Y = 150;
const STATS_Y = 372;
const BUTTONS_Y = 560;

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
  private newGame!: Button;
  private halo!: Phaser.GameObjects.Image;
  private confirmLeft = 0;
  private clock = 0;

  constructor() {
    super('Win');
  }

  create(): void {
    const { width } = balance.field;
    const stats = game.stats;
    this.confirmLeft = 0;
    this.clock = 0;
    this.input.setDefaultCursor('default');
    addBackdrop(this);

    // What is left of the Core: a slow glow behind the heading, in its colour.
    this.halo = this.add
      .image(width / 2, HEADING_Y, TEX.glow)
      .setTint(CRYSTAL_KINDS[kindIndex('core')].color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.3)
      .setScale((900 / GLOW_SIZE) * SPRITE_SCALE, (320 / GLOW_SIZE) * SPRITE_SCALE);

    this.add
      .text(
        width / 2,
        HEADING_Y,
        'THE CORE IS BROKEN',
        withGlow(textStyle.heading(76), palette.accent, 22),
      )
      .setOrigin(0.5);
    this.add
      .text(width / 2, HEADING_Y + 72, 'You win.', textStyle.body(30))
      .setOrigin(0.5)
      .setAlpha(0.9);

    addPanel(this, width / 2, STATS_Y, 1040, 150);
    const columns = [width / 2 - 375, width / 2 - 125, width / 2 + 125, width / 2 + 375];
    this.stat(columns[0], 'TIME TO WIN', clock(stats.playSeconds));
    this.stat(columns[1], 'RUNS', formatNumber(stats.runs));
    this.stat(columns[2], 'TOTAL SHARDS', formatNumber(stats.totalShards));
    this.stat(columns[3], 'BEST COMBO', formatNumber(stats.bestCombo));
    for (let i = 1; i < columns.length; i++) {
      this.add.rectangle((columns[i - 1] + columns[i]) / 2, STATS_Y, 1, 90, palette.accent, 0.25);
    }

    addButton(this, width / 2 - 170, BUTTONS_Y, 'KEEP PLAYING', {
      width: 300,
      height: 68,
      fontSize: 30,
      hint: 'SPACE or ENTER',
      primary: true,
      onClick: () => this.keepPlaying(),
    });
    this.newGame = addButton(this, width / 2 + 170, BUTTONS_Y, 'NEW GAME', {
      width: 300,
      height: 68,
      fontSize: 30,
      hint: 'wipes your save',
      onClick: () => this.onNewGame(),
    });

    addKeyHint(this);
    const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
    this.input.keyboard?.on(`${keyDown}SPACE`, this.onPrimaryKey, this);
    this.input.keyboard?.on(`${keyDown}ENTER`, this.onPrimaryKey, this);
    fitScene(this);
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.1);
    this.clock += dt;
    this.halo.setAlpha(0.26 + 0.08 * Math.sin(this.clock * 1.6));
    if (this.confirmLeft <= 0) return;
    this.confirmLeft -= dt;
    if (this.confirmLeft <= 0) this.newGame.setLabel('NEW GAME', palette.uiText);
  }

  private stat(x: number, label: string, value: string): void {
    this.add
      .text(x, STATS_Y - 34, label, textStyle.label(19))
      .setOrigin(0.5)
      .setAlpha(0.7);
    this.add.text(x, STATS_Y + 14, value, textStyle.number(44, palette.shards)).setOrigin(0.5);
  }

  private keepPlaying(): void {
    this.scene.start('Tree');
  }

  /** The first click asks; the second, within a few seconds, wipes the save. */
  private onNewGame(): void {
    if (this.confirmLeft <= 0) {
      this.confirmLeft = CONFIRM_SECONDS;
      this.newGame.setLabel('CLICK AGAIN TO WIPE', palette.warning);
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
