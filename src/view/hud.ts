import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS, kindIndex } from '../rules/crystals';
import { formatNumber } from '../rules/format';
import { comboMultiplier, coreProgress, type RunState } from '../rules/run';
import { palette } from './palette';
import { SPRITE_SCALE, TEX } from './textures';
import { addTopStrip, textStyle } from './ui';

const BAR_HEIGHT = 6;
const COMBO_WINDOW_WIDTH = 120;
/** The shard icon by the counter is the shard texture at 1.7 times its game size. */
const ICON_SCALE = 1.7 * SPRITE_SCALE;
const CORE_BAR_WIDTH = 600;
const CORE_BAR_HEIGHT = 10;
/** The round buttons at the right end of the strip. */
const BUTTON_RADIUS = 19;
const BUTTON_GAP = 48;
/** The multiplier grows by this share by the time the combo reaches its cap. */
const COMBO_GROWTH = 0.32;
/** And by this share more for a moment when the combo passes a multiple of 10. */
const COMBO_PULSE = 0.28;
/** A notice stays up this long, fading out over its last second. */
const NOTICE_SECONDS = 8;
/**
 * The combo text takes the next of these each time the combo passes a multiple of 10, and
 * stays on the last. The colours are the crystal colours of SPEC section 7.
 */
const COMBO_TINTS = [
  palette.uiText,
  palette.accent,
  palette.shards,
  palette.gold,
  palette.blast,
  CRYSTAL_KINDS[kindIndex('ruby')].color,
  CRYSTAL_KINDS[kindIndex('amethyst')].color,
];

export interface HudActions {
  onMute(): void;
  onPause(): void;
}

/**
 * The HUD strip (SPEC section 7): shards on the left, the combo multiplier in the centre,
 * mute and pause on the right, and the timer bar along the bottom edge.
 */
export class Hud {
  /** Where swept-up pieces fly to. */
  readonly counterX = 40;
  readonly counterY: number;

  private readonly shardIcon: Phaser.GameObjects.Image;
  private readonly shardText: Phaser.GameObjects.Text;
  private readonly comboText: Phaser.GameObjects.Text;
  private readonly comboLabel: Phaser.GameObjects.Text;
  private readonly comboWindow: Phaser.GameObjects.Rectangle;
  private readonly timerBar: Phaser.GameObjects.Rectangle;
  private readonly muteIcon: Phaser.GameObjects.Image;
  private readonly overtimeLabel: Phaser.GameObjects.Text;
  private readonly coreTrack: Phaser.GameObjects.Rectangle;
  private readonly coreBar: Phaser.GameObjects.Rectangle;
  private readonly coreLabel: Phaser.GameObjects.Text;
  private readonly notice: Phaser.GameObjects.Text;

  // Text is redrawn only when the shown value changes; a redraw uploads a texture.
  private shownShards = -1;
  private shownCombo = -1;
  private shownWarning = false;
  private shownCorePercent = -1;
  private pop = 0;
  /** 1 right after the combo passes a multiple of 10, falling to 0. */
  private comboPulse = 0;
  private shownTier = 0;
  /** 1 right after Overtime adds time, falling to 0. */
  private overtime = 0;
  /** Seconds the notice has left on screen. */
  private noticeLeft = 0;
  private clock = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, actions: HudActions) {
    const { width, hudHeight } = balance.field;
    const midY = (hudHeight - BAR_HEIGHT) / 2;
    this.counterY = midY;

    const strip = addTopStrip(scene, hudHeight);
    this.shardIcon = scene.add.image(this.counterX, midY, TEX.shard).setScale(ICON_SCALE);
    this.shardText = scene.add
      .text(this.counterX + 26, midY, '0', textStyle.number(40, palette.shards))
      .setOrigin(0, 0.5);

    // The multiplier sits above its label, so it can grow without covering it.
    this.comboText = scene.add.text(width / 2, 29, 'x1.00', textStyle.number(28)).setOrigin(0.5);
    this.comboLabel = scene.add.text(width / 2, 58, 'COMBO 0', textStyle.label(14)).setOrigin(0.5);
    this.comboWindow = scene.add
      .rectangle(width / 2 - COMBO_WINDOW_WIDTH / 2, 69, COMBO_WINDOW_WIDTH, 3, palette.accent, 1)
      .setOrigin(0, 0.5);

    const track = scene.add
      .rectangle(0, hudHeight - BAR_HEIGHT, width, BAR_HEIGHT, 0x000000, 0.5)
      .setOrigin(0);
    this.timerBar = scene.add
      .rectangle(0, hudHeight - BAR_HEIGHT, width, BAR_HEIGHT, palette.accent, 1)
      .setOrigin(0);

    const pauseX = width - 16 - BUTTON_RADIUS;
    const muteX = pauseX - BUTTON_GAP;
    const pause = this.roundButton(scene, pauseX, midY, TEX.iconPause, actions.onPause);
    const mute = this.roundButton(scene, muteX, midY, TEX.iconSound, actions.onMute);
    this.muteIcon = mute[1];

    this.overtimeLabel = scene.add
      .text(muteX - BUTTON_RADIUS - 16, midY, '+1 s', textStyle.number(20, palette.gold))
      .setOrigin(1, 0.5)
      .setAlpha(0);

    // The Core HP bar sits just under the strip, and only shows in a run with a Core.
    const coreLeft = (width - CORE_BAR_WIDTH) / 2;
    const coreY = hudHeight + 16;
    const coreColor = CRYSTAL_KINDS[kindIndex('core')].color;
    this.coreTrack = scene.add
      .rectangle(coreLeft, coreY, CORE_BAR_WIDTH, CORE_BAR_HEIGHT, 0x000000, 0.6)
      .setOrigin(0, 0.5)
      .setStrokeStyle(1, coreColor, 0.6)
      .setVisible(false);
    this.coreBar = scene.add
      .rectangle(coreLeft, coreY, CORE_BAR_WIDTH, CORE_BAR_HEIGHT, coreColor, 1)
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.coreLabel = scene.add
      .text(coreLeft - 12, coreY, 'CORE 100%', textStyle.label(16, coreColor))
      .setOrigin(1, 0.5)
      .setVisible(false);

    // Below the Core bar, so the two can show together.
    this.notice = scene.add
      .text(width / 2, hudHeight + 44, '', textStyle.label(18, palette.gold))
      .setOrigin(0.5)
      .setVisible(false);

    layer.add([this.coreTrack, this.coreBar, this.coreLabel, this.notice]);
    layer.add(strip);
    layer.add([
      this.overtimeLabel,
      this.shardIcon,
      this.shardText,
      this.comboText,
      this.comboLabel,
      this.comboWindow,
      track,
      this.timerBar,
    ]);
    layer.add(pause);
    layer.add(mute);
  }

  /** A round icon button that lights up under the pointer. Returns its disc and its icon. */
  private roundButton(
    scene: Phaser.Scene,
    x: number,
    y: number,
    icon: string,
    onClick: () => void,
  ): [Phaser.GameObjects.Arc, Phaser.GameObjects.Image] {
    const disc = scene.add
      .circle(x, y, BUTTON_RADIUS, palette.panel, 1)
      .setStrokeStyle(2, palette.accent, 0.4)
      .setInteractive({ useHandCursor: true });
    const image = scene.add.image(x, y, icon).setScale(SPRITE_SCALE).setTint(palette.uiText);
    disc.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      disc.setFillStyle(palette.panelHover, 1).setStrokeStyle(2, palette.accent, 1);
    });
    disc.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      disc.setFillStyle(palette.panel, 1).setStrokeStyle(2, palette.accent, 0.4);
    });
    disc.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, onClick);
    return [disc, image];
  }

  /** The mute button shows a crossed-out speaker while the sound is off. */
  setMuted(muted: boolean): void {
    this.muteIcon
      .setTexture(muted ? TEX.iconMuted : TEX.iconSound)
      .setTint(muted ? palette.warning : palette.uiText);
  }

  /** Overtime added a second: a short note by the timer bar. */
  showOvertime(): void {
    this.overtime = 1;
  }

  /** Says something under the strip for a few seconds, such as a change of Quality. */
  showNotice(message: string): void {
    this.notice.setText(message).setAlpha(1).setVisible(true);
    this.noticeLeft = NOTICE_SECONDS;
  }

  /** The notice on screen right now, or an empty string. */
  get noticeText(): string {
    return this.noticeLeft > 0 ? this.notice.text : '';
  }

  /** The combo passed a multiple of 10: the combo text pulses and takes the next tint. */
  comboMilestone(): void {
    this.comboPulse = 1;
  }

  /** The counter jumps a little when a piece is collected. */
  popShards(): void {
    this.pop = 1;
  }

  update(state: RunState, shownShards: number, dt: number): void {
    this.clock += dt;

    // Compared as a number first: this runs every frame, and formatting makes a string.
    const whole = Math.floor(shownShards);
    if (whole !== this.shownShards) {
      this.shownShards = whole;
      this.shardText.setText(formatNumber(whole));
    }
    this.pop = Math.max(0, this.pop - dt * 8);
    this.shardText.setScale(1 + 0.18 * this.pop);
    this.shardIcon.setScale(ICON_SCALE * (1 + 0.25 * this.pop));

    if (state.combo !== this.shownCombo) {
      this.shownCombo = state.combo;
      this.comboText.setText(`x${comboMultiplier(state).toFixed(2)}`);
      this.comboLabel.setText(`COMBO ${formatNumber(state.combo)}`);
    }
    const active = state.combo > 0;
    // Grows with the combo until the multiplier cap, then holds. Momentum raises the cap,
    // so the size follows the share of the way there and tops out the same at any level.
    const span = state.stats.comboMaxMult - 1;
    const share = span > 0 ? Math.min((state.combo * balance.combo.step) / span, 1) : 0;
    this.comboPulse = Math.max(0, this.comboPulse - dt * 4);
    this.comboText
      .setScale((1 + COMBO_GROWTH * share) * (1 + COMBO_PULSE * this.comboPulse))
      .setAlpha(active ? 1 : 0.35);
    // The tint follows the combo itself, so it drops back the moment the combo resets.
    const tier = Math.min(Math.floor(state.combo / 10), COMBO_TINTS.length - 1);
    if (tier !== this.shownTier) {
      this.shownTier = tier;
      this.comboText.setTint(COMBO_TINTS[tier]);
      this.comboLabel.setTint(COMBO_TINTS[tier]);
    }
    this.comboLabel.setAlpha(active ? 0.85 : 0.35);
    this.comboWindow
      .setVisible(active)
      .setScale(Math.max(0, 1 - state.comboTimer / state.stats.comboWindow), 1);

    // Overtime can push the time left past the run length; the bar just stays full.
    this.timerBar.setScale(Phaser.Math.Clamp(state.timeLeft / state.stats.runSeconds, 0, 1), 1);
    if (state.coreSlot >= 0) {
      const left = 1 - coreProgress(state);
      // Rounded up, so the label only reads 0% once the Core has broken.
      const percent = Math.ceil(left * 100);
      this.coreBar.setScale(left, 1);
      if (percent !== this.shownCorePercent) {
        this.shownCorePercent = percent;
        this.coreLabel.setText(`CORE ${percent}%`);
        this.coreTrack.setVisible(true);
        this.coreBar.setVisible(true);
        this.coreLabel.setVisible(true);
      }
    }

    if (this.overtime > 0) {
      this.overtime = Math.max(0, this.overtime - dt);
      this.overtimeLabel.setAlpha(this.overtime);
    }
    if (this.noticeLeft > 0) {
      this.noticeLeft = Math.max(0, this.noticeLeft - dt);
      this.notice.setAlpha(Math.min(1, this.noticeLeft)).setVisible(this.noticeLeft > 0);
    }
    const warning = state.timeLeft <= balance.run.warningSeconds;
    if (warning !== this.shownWarning) {
      this.shownWarning = warning;
      this.timerBar.setFillStyle(warning ? palette.warning : palette.accent, 1);
    }
    this.timerBar.setAlpha(warning ? 0.65 + 0.35 * Math.sin(this.clock * 14) : 1);
  }
}
