import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS, kindIndex } from '../rules/crystals';
import { formatNumber } from '../rules/format';
import { comboMultiplier, coreProgress, type RunState } from '../rules/run';
import { css, fonts, palette } from './palette';
import { SPRITE_SCALE, TEX } from './textures';

const BAR_HEIGHT = 6;
const COMBO_WINDOW_WIDTH = 120;
/** The shard icon by the counter is the shard texture at 1.7 times its game size. */
const ICON_SCALE = 1.7 * SPRITE_SCALE;
const CORE_BAR_WIDTH = 600;
const CORE_BAR_HEIGHT = 10;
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

/** The HUD strip: shards on the left, combo in the centre, the timer bar along the bottom. */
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
  private readonly mutedLabel: Phaser.GameObjects.Text;
  private readonly overtimeLabel: Phaser.GameObjects.Text;
  private readonly coreTrack: Phaser.GameObjects.Rectangle;
  private readonly coreBar: Phaser.GameObjects.Rectangle;
  private readonly coreLabel: Phaser.GameObjects.Text;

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
  private clock = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    const { width, hudHeight } = balance.field;
    const midY = (hudHeight - BAR_HEIGHT) / 2;
    this.counterY = midY;

    const strip = scene.add.rectangle(0, 0, width, hudHeight, palette.hudStrip, 1).setOrigin(0);
    this.shardIcon = scene.add.image(this.counterX, midY, TEX.shard).setScale(ICON_SCALE);
    this.shardText = scene.add
      .text(this.counterX + 26, midY, '0', {
        fontFamily: fonts.numbers,
        fontSize: 40,
        fontStyle: 'bold',
        color: css(palette.shards),
      })
      .setOrigin(0, 0.5);

    this.comboText = scene.add
      .text(width / 2, midY - 8, 'x1.00', {
        fontFamily: fonts.numbers,
        fontSize: 30,
        fontStyle: 'bold',
        color: css(palette.uiText),
      })
      .setOrigin(0.5);
    this.comboLabel = scene.add
      .text(width / 2, hudHeight - BAR_HEIGHT - 22, 'COMBO 0', {
        fontFamily: fonts.heading,
        fontSize: 14,
        color: css(palette.uiText),
      })
      .setOrigin(0.5);
    this.comboWindow = scene.add
      .rectangle(
        width / 2 - COMBO_WINDOW_WIDTH / 2,
        hudHeight - BAR_HEIGHT - 10,
        COMBO_WINDOW_WIDTH,
        3,
        palette.accent,
        1,
      )
      .setOrigin(0, 0.5);

    const track = scene.add
      .rectangle(0, hudHeight - BAR_HEIGHT, width, BAR_HEIGHT, 0x000000, 0.5)
      .setOrigin(0);
    this.timerBar = scene.add
      .rectangle(0, hudHeight - BAR_HEIGHT, width, BAR_HEIGHT, palette.accent, 1)
      .setOrigin(0);

    this.mutedLabel = scene.add
      .text(width - 24, midY, 'MUTED (M)', {
        fontFamily: fonts.heading,
        fontSize: 18,
        color: css(palette.uiText),
      })
      .setOrigin(1, 0.5)
      .setAlpha(0.6)
      .setVisible(false);

    this.overtimeLabel = scene.add
      .text(width - 24, hudHeight - BAR_HEIGHT - 14, '+1 s', {
        fontFamily: fonts.numbers,
        fontSize: 18,
        fontStyle: 'bold',
        color: css(palette.gold),
      })
      .setOrigin(1, 0.5)
      .setAlpha(0);

    // The Core HP bar sits just under the strip, and only shows in a run with a Core.
    const coreLeft = (width - CORE_BAR_WIDTH) / 2;
    const coreY = hudHeight + 14;
    this.coreTrack = scene.add
      .rectangle(coreLeft, coreY, CORE_BAR_WIDTH, CORE_BAR_HEIGHT, 0x000000, 0.6)
      .setOrigin(0, 0.5)
      .setStrokeStyle(1, palette.uiText, 0.5)
      .setVisible(false);
    this.coreBar = scene.add
      .rectangle(coreLeft, coreY, CORE_BAR_WIDTH, CORE_BAR_HEIGHT, palette.uiText, 1)
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.coreLabel = scene.add
      .text(coreLeft - 12, coreY, 'CORE 100%', {
        fontFamily: fonts.heading,
        fontSize: 16,
        fontStyle: 'bold',
        color: css(palette.uiText),
      })
      .setOrigin(1, 0.5)
      .setVisible(false);

    layer.add([
      this.coreTrack,
      this.coreBar,
      this.coreLabel,
      strip,
      this.mutedLabel,
      this.overtimeLabel,
      this.shardIcon,
      this.shardText,
      this.comboText,
      this.comboLabel,
      this.comboWindow,
      track,
      this.timerBar,
    ]);
  }

  setMuted(muted: boolean): void {
    this.mutedLabel.setVisible(muted);
  }

  /** Overtime added a second: a short note by the timer bar. */
  showOvertime(): void {
    this.overtime = 1;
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
      this.comboLabel.setText(`COMBO ${state.combo}`);
    }
    const active = state.combo > 0;
    // Grows with the combo until the multiplier cap, then holds. Momentum raises the cap,
    // so the size follows the share of the way there and tops out the same at any level.
    const span = state.stats.comboMaxMult - 1;
    const share = span > 0 ? Math.min((state.combo * balance.combo.step) / span, 1) : 0;
    this.comboPulse = Math.max(0, this.comboPulse - dt * 4);
    this.comboText
      .setScale((1 + 0.45 * share) * (1 + 0.4 * this.comboPulse))
      .setAlpha(active ? 1 : 0.35);
    // The tint follows the combo itself, so it drops back the moment the combo resets.
    const tier = Math.min(Math.floor(state.combo / 10), COMBO_TINTS.length - 1);
    if (tier !== this.shownTier) {
      this.shownTier = tier;
      this.comboText.setTint(COMBO_TINTS[tier]);
      this.comboLabel.setTint(COMBO_TINTS[tier]);
    }
    this.comboLabel.setAlpha(active ? 0.8 : 0.35);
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
    const warning = state.timeLeft <= balance.run.warningSeconds;
    if (warning !== this.shownWarning) {
      this.shownWarning = warning;
      this.timerBar.setFillStyle(warning ? palette.warning : palette.accent, 1);
    }
    this.timerBar.setAlpha(warning ? 0.65 + 0.35 * Math.sin(this.clock * 14) : 1);
  }
}
