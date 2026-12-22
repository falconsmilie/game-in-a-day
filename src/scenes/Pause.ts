import Phaser from 'phaser';
import { toggleMuted } from '../audio/sfx';
import { balance } from '../rules/balance';
import { game, resetProgress, saveGame } from '../store';
import { fitScene, updateRenderScale } from '../view/display';
import { palette } from '../view/palette';
import { addButton, addPanel, type Button, textStyle, withGlow } from '../view/ui';

export interface PauseData {
  /** The scene that opened the overlay and is paused under it. */
  from: string;
}

const PANEL_WIDTH = 460;
const ROW_HEIGHT = 58;
const ROWS = 5;
/** "Reset progress" asks again, and the second click has to come within this long. */
const CONFIRM_SECONDS = 4;

/**
 * The pause overlay (SPEC section 2): Resume, Mute, Quality, Screen shake and Reset
 * progress. It runs over the scene that opened it, which stays paused until Resume.
 */
export class PauseScene extends Phaser.Scene {
  private from = 'Run';
  // Assigned in create(), which Phaser always runs before update().
  private soundRow!: Button;
  private qualityRow!: Button;
  private shakeRow!: Button;
  private resetRow!: Button;
  private confirmLeft = 0;

  constructor() {
    super('Pause');
  }

  create(data: PauseData): void {
    const { width, height } = balance.field;
    this.from = data.from;
    this.confirmLeft = 0;
    this.input.setDefaultCursor('default');

    this.add.rectangle(0, 0, width, height, 0x000000, 0.62).setOrigin(0);
    const panelHeight = 110 + ROWS * ROW_HEIGHT;
    const top = (height - panelHeight) / 2;
    addPanel(this, width / 2, height / 2, PANEL_WIDTH, panelHeight);
    this.add
      .text(width / 2, top + 50, 'PAUSED', withGlow(textStyle.heading(42), palette.accent, 16))
      .setOrigin(0.5);

    const rowY = (index: number) => top + 118 + index * ROW_HEIGHT;
    this.row(rowY(0), 'RESUME', () => this.resume(), true);
    this.soundRow = this.row(rowY(1), '', () => this.toggleSound());
    this.qualityRow = this.row(rowY(2), '', () => this.toggleQuality());
    this.shakeRow = this.row(rowY(3), '', () => this.toggleShake());
    this.resetRow = this.row(rowY(4), '', () => this.onReset());
    this.refresh();

    this.add
      .text(
        width / 2,
        top + panelHeight + 24,
        'ESC or SPACE to resume      M to mute',
        textStyle.label(15),
      )
      .setOrigin(0.5)
      .setAlpha(0.6);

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

  private row(y: number, label: string, onClick: () => void, primary = false): Button {
    return addButton(this, balance.field.width / 2, y, label, {
      width: PANEL_WIDTH - 70,
      height: ROW_HEIGHT - 12,
      fontSize: 24,
      primary,
      onClick,
    });
  }

  private refresh(): void {
    const settings = game.settings;
    const confirming = this.confirmLeft > 0;
    this.soundRow.setLabel(`SOUND  ${settings.muted ? 'OFF' : 'ON'}`);
    this.qualityRow.setLabel(`QUALITY  ${settings.quality === 'low' ? 'LOW' : 'HIGH'}`);
    this.shakeRow.setLabel(`SCREEN SHAKE  ${settings.shake ? 'ON' : 'OFF'}`);
    this.resetRow.setLabel(
      confirming ? 'CLICK AGAIN TO WIPE YOUR SAVE' : 'RESET PROGRESS',
      confirming ? palette.warning : palette.uiText,
    );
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
