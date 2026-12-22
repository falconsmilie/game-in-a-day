import Phaser from 'phaser';
import { toggleMuted } from '../audio/sfx';
import { balance } from '../rules/balance';
import { game, resetProgress, saveGame } from '../store';
import { fitScene, updateRenderScale } from '../view/display';
import { css, fonts, palette } from '../view/palette';

export interface PauseData {
  /** The scene that opened the overlay and is paused under it. */
  from: string;
}

const PANEL_WIDTH = 460;
const ROW_HEIGHT = 58;
/** "Reset progress" asks again, and the second click has to come within this long. */
const CONFIRM_SECONDS = 4;

/**
 * The pause overlay (SPEC section 2): Resume, Mute, Quality, Screen shake and Reset
 * progress. It runs over the scene that opened it, which stays paused until Resume.
 */
export class PauseScene extends Phaser.Scene {
  private from = 'Run';
  // Assigned in create(), which Phaser always runs before update().
  private soundRow!: Phaser.GameObjects.Text;
  private qualityRow!: Phaser.GameObjects.Text;
  private shakeRow!: Phaser.GameObjects.Text;
  private resetRow!: Phaser.GameObjects.Text;
  private confirmLeft = 0;

  constructor() {
    super('Pause');
  }

  create(data: PauseData): void {
    const { width, height } = balance.field;
    this.from = data.from;
    this.confirmLeft = 0;
    this.input.setDefaultCursor('default');

    this.add.rectangle(0, 0, width, height, 0x000000, 0.6).setOrigin(0);
    const rows = 5;
    const panelHeight = 110 + rows * ROW_HEIGHT;
    const top = (height - panelHeight) / 2;
    this.add
      .rectangle(width / 2, height / 2, PANEL_WIDTH, panelHeight, palette.hudStrip, 0.97)
      .setRounded(18)
      .setStrokeStyle(2, palette.accent, 0.8);
    this.add
      .text(width / 2, top + 48, 'PAUSED', {
        fontFamily: fonts.heading,
        fontSize: 40,
        fontStyle: 'bold',
        color: css(palette.accent),
      })
      .setOrigin(0.5);

    const rowY = (index: number) => top + 118 + index * ROW_HEIGHT;
    this.row(rowY(0), 'RESUME  (Esc)', this.resume);
    this.soundRow = this.row(rowY(1), '', this.toggleSound);
    this.qualityRow = this.row(rowY(2), '', this.toggleQuality);
    this.shakeRow = this.row(rowY(3), '', this.toggleShake);
    this.resetRow = this.row(rowY(4), '', this.onReset);
    this.refresh();

    const keyboard = this.input.keyboard;
    if (keyboard) {
      const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
      keyboard.on(`${keyDown}ESC`, this.onResumeKey, this);
      keyboard.on(`${keyDown}SPACE`, this.onResumeKey, this);
      keyboard.on(`${keyDown}ENTER`, this.onResumeKey, this);
      keyboard.on(`${keyDown}M`, this.onMuteKey, this);
    }
    fitScene(this);
  }

  override update(_time: number, deltaMs: number): void {
    if (this.confirmLeft <= 0) return;
    this.confirmLeft -= deltaMs / 1000;
    if (this.confirmLeft <= 0) this.refresh();
  }

  private row(y: number, label: string, onClick: () => void): Phaser.GameObjects.Text {
    const text = this.add
      .text(balance.field.width / 2, y, label, {
        fontFamily: fonts.heading,
        fontSize: 26,
        color: css(palette.uiText),
        fixedWidth: PANEL_WIDTH - 60,
        align: 'center',
      })
      .setOrigin(0.5)
      .setPadding(0, 10)
      .setInteractive({ useHandCursor: true });
    text.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, onClick, this);
    return text;
  }

  private refresh(): void {
    const settings = game.settings;
    const confirming = this.confirmLeft > 0;
    this.soundRow.setText(`SOUND: ${settings.muted ? 'OFF' : 'ON'}  (M)`);
    this.qualityRow.setText(`QUALITY: ${settings.quality === 'low' ? 'LOW' : 'HIGH'}`);
    this.shakeRow.setText(`SCREEN SHAKE: ${settings.shake ? 'ON' : 'OFF'}`);
    this.resetRow
      .setText(confirming ? 'CLICK AGAIN TO WIPE YOUR SAVE' : 'RESET PROGRESS')
      .setColor(css(confirming ? palette.warning : palette.uiText));
  }

  private resume(): void {
    this.scene.resume(this.from);
    this.scene.stop();
  }

  private toggleSound(): void {
    toggleMuted();
    this.refresh();
  }

  private toggleQuality(): void {
    game.settings.quality = game.settings.quality === 'low' ? 'high' : 'low';
    saveGame();
    // Quality decides how large the game is drawn, so the canvas may change size here.
    updateRenderScale(this.game);
    this.refresh();
  }

  private toggleShake(): void {
    game.settings.shake = !game.settings.shake;
    saveGame();
    this.refresh();
  }

  private onReset(): void {
    if (this.confirmLeft <= 0) {
      this.confirmLeft = CONFIRM_SECONDS;
      this.refresh();
      return;
    }
    resetProgress();
    // The run or tree under the overlay belongs to the wiped game.
    this.scene.stop('Results');
    this.scene.stop(this.from);
    this.scene.start('Title');
  }

  private onResumeKey(event: KeyboardEvent): void {
    if (!event.repeat) this.resume();
  }

  private onMuteKey(event: KeyboardEvent): void {
    if (!event.repeat) this.toggleSound();
  }
}
