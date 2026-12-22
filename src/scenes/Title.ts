import Phaser from 'phaser';
import { unlockAudio } from '../audio/sfx';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS, kindIndex } from '../rules/crystals';
import { formatNumber } from '../rules/format';
import { hasProgress } from '../rules/game';
import { game, resetProgress } from '../store';
import { fitScene } from '../view/display';
import { palette } from '../view/palette';
import { crystalTexture, GLOW_SIZE, SPRITE_SCALE, TEX } from '../view/textures';
import { addBackdrop, addButton, type Button, textStyle, withGlow } from '../view/ui';

/** "Reset progress" asks again, and the second click has to come within this long. */
const CONFIRM_SECONDS = 4;
const TITLE_Y = 250;
/** Crystals that drift round the edge of the screen: kind, position, shape variant. */
const DECOR: readonly [string, number, number, number][] = [
  ['common', 150, 170, 0],
  ['dense', 1120, 150, 1],
  ['volatile', 250, 560, 0],
  ['common', 1010, 600, 2],
  ['amethyst', 95, 390, 1],
  ['gilded', 1190, 420, 0],
  ['dense', 410, 110, 2],
  ['common', 880, 95, 1],
  ['ruby', 1130, 640, 0],
  ['volatile', 60, 640, 2],
];
/** How far a decoration bobs up and down, in pixels. */
const BOB = 7;

/**
 * Name and "Click to start". The click is also the user gesture that lets audio start.
 * With a save, it leads to the Tree screen instead of a first run.
 */
export class TitleScene extends Phaser.Scene {
  private resetButton: Button | null = null;
  private prompt: Phaser.GameObjects.Text | null = null;
  private decor: Phaser.GameObjects.Image[] = [];
  private confirmLeft = 0;
  private clock = 0;

  constructor() {
    super('Title');
  }

  create(): void {
    const { width, height } = balance.field;
    const saved = hasProgress(game);
    this.resetButton = null;
    this.confirmLeft = 0;
    this.clock = 0;
    this.input.setDefaultCursor('default');
    addBackdrop(this);
    this.addDecor();

    // The name in two colours: the plinks in the pulse colour, the boom in the blast colour.
    const plink = this.add
      .text(0, TITLE_Y, 'PLINK, PLINK,', withGlow(textStyle.heading(92), palette.accent, 22))
      .setOrigin(0, 0.5);
    const boom = this.add
      .text(0, TITLE_Y, 'BOOM', withGlow(textStyle.heading(92, palette.blast), palette.blast, 22))
      .setOrigin(0, 0.5);
    // Each text is padded for its glow, so the two overlap by that padding to sit a word apart.
    const overlap = 2 * 22 - 26;
    const left = (width - (plink.width + boom.width - overlap)) / 2;
    plink.setX(left);
    boom.setX(left + plink.width - overlap);

    this.add
      .text(
        width / 2,
        TITLE_Y + 78,
        'Sweep the pulse through the crystals. Bank the shards. Break the Core.',
        textStyle.body(22),
      )
      .setOrigin(0.5)
      .setAlpha(0.75);

    this.prompt = this.add
      .text(
        width / 2,
        TITLE_Y + 170,
        saved ? 'CLICK TO CONTINUE' : 'CLICK TO START',
        textStyle.heading(36, palette.uiText),
      )
      .setOrigin(0.5);
    this.add
      .text(width / 2, TITLE_Y + 206, 'or press SPACE', textStyle.label(16))
      .setOrigin(0.5)
      .setAlpha(0.55);

    if (saved) {
      const runs = game.stats.runs;
      this.add
        .text(
          width / 2,
          TITLE_Y + 258,
          `${formatNumber(runs)} ${runs === 1 ? 'run' : 'runs'} played, ${formatNumber(game.bank)} shards banked`,
          textStyle.label(20, palette.shards),
        )
        .setOrigin(0.5)
        .setAlpha(0.85);

      this.resetButton = addButton(this, width / 2, height - 60, 'RESET PROGRESS', {
        width: 250,
        height: 40,
        fontSize: 18,
        onClick: () => this.onReset(),
      });
      this.resetButton.box.setAlpha(0.8);
    }

    this.add
      .text(24, height - 24, 'M  mute      ESC  pause', textStyle.label(15))
      .setOrigin(0, 0.5)
      .setAlpha(0.5);

    this.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
    const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
    this.input.keyboard?.on(`${keyDown}SPACE`, this.onPrimaryKey, this);
    this.input.keyboard?.on(`${keyDown}ENTER`, this.onPrimaryKey, this);
    fitScene(this);
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.1);
    this.clock += dt;
    this.prompt?.setAlpha(0.72 + 0.28 * Math.sin(this.clock * 3.2));
    // Each decoration is a glow and a crystal, one after the other in the list.
    for (let i = 0; i < this.decor.length; i++) {
      const spot = DECOR[i >> 1];
      const sprite = this.decor[i];
      sprite.y = spot[2] + Math.sin(this.clock * 0.8 + (i >> 1) * 1.7) * BOB;
      if ((i & 1) === 1) sprite.rotation += dt * 0.12 * ((i >> 1) % 2 === 0 ? 1 : -1);
    }

    if (this.confirmLeft <= 0) return;
    this.confirmLeft -= dt;
    if (this.confirmLeft <= 0) this.showResetLabel(false);
  }

  private addDecor(): void {
    this.decor = [];
    for (const [id, x, y, variant] of DECOR) {
      const kind = kindIndex(id);
      const def = CRYSTAL_KINDS[kind];
      const glow = this.add
        .image(x, y, TEX.glow)
        .setTint(def.color)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.4)
        .setScale(((def.radius * 3.6) / GLOW_SIZE) * SPRITE_SCALE);
      const body = this.add
        .image(x, y, crystalTexture(kind, variant))
        .setScale(SPRITE_SCALE)
        .setRotation(x * 0.01)
        .setAlpha(0.9);
      this.decor.push(glow, body);
    }
  }

  private showResetLabel(confirming: boolean): void {
    this.resetButton?.setLabel(
      confirming ? 'CLICK AGAIN TO WIPE' : 'RESET PROGRESS',
      confirming ? palette.warning : palette.uiText,
    );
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
