import Phaser from 'phaser';
import { playSound, toggleMuted } from '../audio/sfx';
import { balance } from '../rules/balance';
import { formatNumber } from '../rules/format';
import {
  cost,
  type NodeState,
  nodeState,
  purchase,
  requirementText,
  TREE_HUB,
  UPGRADES,
  type UpgradeDef,
  type UpgradeId,
  upgradeDef,
} from '../rules/upgrades';
import { game, saveGame } from '../store';
import { fitScene } from '../view/display';
import { branchColors, css, fonts, palette } from '../view/palette';
import { GLOW_SIZE, SPRITE_SCALE, TEX } from '../view/textures';
import { addBackdrop } from '../view/ui';

const NODE_RADIUS = 26;
const CAPSTONE_RADIUS = 36;
/** Holding the button on a node buys again after this long, then at this pace (SPEC 5). */
const HOLD_DELAY_SECONDS = 0.3;
const HOLD_REPEAT_SECONDS = 0.1;
const TOP_STRIP = 80;
const TOOLTIP_WIDTH = 310;
const TOOLTIP_PAD = 12;
const PIP_WIDTH = 8;
const PIP_HEIGHT = 6;
const PIP_GAP = 2;
/** Lights that run along a link to a node when it is bought. */
const RUNNER_POOL = 8;
const RUNNER_SECONDS = 0.22;
/** The bank closes this share of the gap to its real value each second. */
const BANK_COUNT_RATE = 9;

const DEPTH = { links: 0, runner: 0.5, glow: 1, node: 2, label: 3, pips: 3, ui: 5, tooltip: 10 };

interface NodeView {
  def: UpgradeDef;
  radius: number;
  color: number;
  state: NodeState | null;
  /** Text under the node as last drawn, so a refresh only redraws what changed. */
  shownSub: string;
  glow: Phaser.GameObjects.Image;
  circle: Phaser.GameObjects.Arc;
  glyph: Phaser.GameObjects.Text;
  name: Phaser.GameObjects.Text;
  sub: Phaser.GameObjects.Text;
  /** 1 right after a purchase, falling to 0. */
  pop: number;
  /** 1 right after a refused purchase, falling to 0. */
  shake: number;
}

/**
 * What a locked node shows under its name, on two short lines so neighbours never collide:
 * "Needs / Pulse Power 3", or "Needs Overcharge 1 / and Deep Veins 2".
 */
function lockedLabel(id: UpgradeId): string {
  const needs = requirementText(id);
  return needs.includes(' and ') ? `Needs ${needs.replace(' and ', '\nand ')}` : `Needs\n${needs}`;
}

/** The skill tree: spend shards, then go again. Layout comes from the upgrade table. */
export class TreeScene extends Phaser.Scene {
  private nodes: NodeView[] = [];
  // Assigned in create(), which Phaser always runs before update().
  private links!: Phaser.GameObjects.Graphics;
  private pips!: Phaser.GameObjects.Graphics;
  private bankText!: Phaser.GameObjects.Text;
  private coreText!: Phaser.GameObjects.Text;
  private mutedText!: Phaser.GameObjects.Text;
  private tipBox!: Phaser.GameObjects.Rectangle;
  private tipTitle!: Phaser.GameObjects.Text;
  private tipLevel!: Phaser.GameObjects.Text;
  private tipNow!: Phaser.GameObjects.Text;
  private tipNext!: Phaser.GameObjects.Text;
  private tipCost!: Phaser.GameObjects.Text;

  private hovered: NodeView | null = null;
  private held: NodeView | null = null;
  private heldSeconds = 0;
  private nextRepeat = 0;
  /** The bank as drawn. It counts toward the real bank after a purchase. */
  private bankValue = 0;
  private shownBank = '';
  private clock = 0;

  private runners: Phaser.GameObjects.Image[] = [];
  private readonly runnerAge = new Float32Array(RUNNER_POOL);
  private readonly runnerFromX = new Float32Array(RUNNER_POOL);
  private readonly runnerFromY = new Float32Array(RUNNER_POOL);
  private readonly runnerToX = new Float32Array(RUNNER_POOL);
  private readonly runnerToY = new Float32Array(RUNNER_POOL);
  private nextRunner = 0;

  constructor() {
    super('Tree');
  }

  create(): void {
    const { width, height } = balance.field;
    this.nodes = [];
    this.hovered = null;
    this.held = null;
    this.bankValue = game.bank;
    this.shownBank = '';
    this.clock = 0;
    this.input.setDefaultCursor('default');
    addBackdrop(this);

    this.add.rectangle(0, 0, width, TOP_STRIP, palette.hudStrip, 1).setOrigin(0);
    this.add.image(40, TOP_STRIP / 2, TEX.shard).setScale(1.7 * SPRITE_SCALE);
    this.bankText = this.add
      .text(66, TOP_STRIP / 2, '0', {
        fontFamily: fonts.numbers,
        fontSize: 40,
        fontStyle: 'bold',
        color: css(palette.shards),
      })
      .setOrigin(0, 0.5);
    this.add
      .text(width / 2, TOP_STRIP / 2, 'UPGRADES', {
        fontFamily: fonts.heading,
        fontSize: 30,
        fontStyle: 'bold',
        color: css(palette.uiText),
      })
      .setOrigin(0.5);
    this.coreText = this.add
      .text(width - 24, TOP_STRIP / 2 - 12, '', {
        fontFamily: fonts.heading,
        fontSize: 20,
        color: css(palette.gold),
      })
      .setOrigin(1, 0.5);
    this.mutedText = this.add
      .text(width - 24, TOP_STRIP / 2 + 14, 'MUTED (M)', {
        fontFamily: fonts.heading,
        fontSize: 16,
        color: css(palette.uiText),
      })
      .setOrigin(1, 0.5)
      .setAlpha(0.6)
      .setVisible(game.settings.muted);

    this.links = this.add.graphics().setDepth(DEPTH.links);
    this.pips = this.add.graphics().setDepth(DEPTH.pips);
    for (const def of UPGRADES) this.nodes.push(this.createNode(def));
    this.runners = [];
    for (let i = 0; i < RUNNER_POOL; i++) {
      this.runners.push(
        this.add
          .image(0, 0, TEX.glow)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale((44 / GLOW_SIZE) * SPRITE_SCALE)
          .setDepth(DEPTH.runner)
          .setVisible(false),
      );
    }

    this.add
      .text(24, height - 22, 'Click a node to buy a level. Hold to keep buying.', {
        fontFamily: fonts.heading,
        fontSize: 16,
        color: css(palette.uiText),
      })
      .setOrigin(0, 0.5)
      .setAlpha(0.7);

    this.createGoAgain();
    this.createTooltip();

    this.input.on(Phaser.Input.Events.POINTER_UP, this.releaseHold, this);
    this.input.on(Phaser.Input.Events.GAME_OUT, this.releaseHold, this);
    const keyboard = this.input.keyboard;
    if (keyboard) {
      const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
      keyboard.on(`${keyDown}SPACE`, this.onPrimaryKey, this);
      keyboard.on(`${keyDown}ENTER`, this.onPrimaryKey, this);
      keyboard.on(`${keyDown}M`, this.onMuteKey, this);
      keyboard.on(`${keyDown}ESC`, this.onPauseKey, this);
    }

    this.refresh();
    fitScene(this);
  }

  /** Redraws from the game state. The debug hook calls this after it changes the state. */
  refresh(): void {
    const { levels, bank } = game;
    this.showBank();
    this.coreText.setText(
      levels.core > 0 ? `CORE BEST ${Math.floor(game.stats.coreBestPercent)}%` : '',
    );

    this.links.clear();
    this.pips.clear();
    for (const node of this.nodes) {
      const def = node.def;
      const state = nodeState(levels, bank, def.id);

      if (def.requires.length === 0) {
        this.drawLink(TREE_HUB.x, TREE_HUB.y, def.x, def.y, true, node.color);
      }
      for (const need of def.requires) {
        const from = upgradeDef(need.id);
        this.drawLink(from.x, from.y, def.x, def.y, levels[need.id] >= need.level, node.color);
      }
      this.drawPips(node, levels[def.id]);

      let sub = 'MAX';
      if (state === 'locked') sub = lockedLabel(def.id);
      else if (state !== 'maxed') sub = formatNumber(cost(def.id, levels[def.id]));
      if (state !== node.state) {
        node.state = state;
        this.styleNode(node, state);
      }
      if (sub !== node.shownSub) {
        node.shownSub = sub;
        node.sub.setText(sub);
      }
    }
    this.fillTooltip();
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.1);
    this.clock += dt;
    game.stats.playSeconds += dt;

    const held = this.held;
    if (held) {
      if (!this.input.activePointer.isDown) {
        this.held = null;
      } else {
        this.heldSeconds += dt;
        while (this.held && this.heldSeconds >= this.nextRepeat) {
          this.nextRepeat += HOLD_REPEAT_SECONDS;
          // A refused repeat ends the hold, so the node does not shake for ever.
          if (!this.buy(held, false)) this.held = null;
        }
      }
    }

    if (this.bankValue !== game.bank) {
      // The bank counts down to its new value instead of jumping there.
      const gap = game.bank - this.bankValue;
      const move = gap * Math.min(1, dt * BANK_COUNT_RATE);
      this.bankValue = Math.abs(gap) < 1 ? game.bank : this.bankValue + move;
      this.showBank();
    }
    this.updateRunners(dt);

    const glowAlpha = 0.45 + 0.25 * Math.sin(this.clock * 5);
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      if (node.state === 'affordable') node.glow.setAlpha(glowAlpha);
      if (node.pop > 0 || node.shake > 0) {
        node.pop = Math.max(0, node.pop - dt * 6);
        node.shake = Math.max(0, node.shake - dt * 4);
        const scale = 1 + 0.22 * node.pop;
        const x = node.def.x + Math.sin(node.shake * 40) * 6 * node.shake;
        node.circle.setScale(scale).setX(x);
        node.glyph.setScale(scale).setX(x);
      }
    }
  }

  /** Redraws the bank text when the number it shows has changed. */
  private showBank(): void {
    const text = formatNumber(this.bankValue);
    if (text === this.shownBank) return;
    this.shownBank = text;
    this.bankText.setText(text);
  }

  /** A purchase: a light runs along each link that leads to the node. */
  private runLights(node: NodeView): void {
    const def = node.def;
    if (def.requires.length === 0) this.runLight(TREE_HUB.x, TREE_HUB.y, def.x, def.y, node.color);
    for (const need of def.requires) {
      const from = upgradeDef(need.id);
      this.runLight(from.x, from.y, def.x, def.y, node.color);
    }
  }

  private runLight(x1: number, y1: number, x2: number, y2: number, color: number): void {
    const i = this.nextRunner;
    this.nextRunner = (i + 1) % RUNNER_POOL;
    this.runnerAge[i] = 0;
    this.runnerFromX[i] = x1;
    this.runnerFromY[i] = y1;
    this.runnerToX[i] = x2;
    this.runnerToY[i] = y2;
    this.runners[i].setPosition(x1, y1).setTint(color).setAlpha(1).setVisible(true);
  }

  private updateRunners(dt: number): void {
    for (let i = 0; i < RUNNER_POOL; i++) {
      const runner = this.runners[i];
      if (!runner.visible) continue;
      this.runnerAge[i] += dt;
      const t = this.runnerAge[i] / RUNNER_SECONDS;
      if (t >= 1) {
        runner.setVisible(false);
        continue;
      }
      // Ease-in: it gathers speed and arrives as the node pops.
      const eased = t * t;
      runner.setPosition(
        this.runnerFromX[i] + (this.runnerToX[i] - this.runnerFromX[i]) * eased,
        this.runnerFromY[i] + (this.runnerToY[i] - this.runnerFromY[i]) * eased,
      );
    }
  }

  private createNode(def: UpgradeDef): NodeView {
    const radius = def.branch === 'capstone' ? CAPSTONE_RADIUS : NODE_RADIUS;
    const color = branchColors[def.branch];
    const glow = this.add
      .image(def.x, def.y, TEX.glow)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(((radius * 4.2) / GLOW_SIZE) * SPRITE_SCALE)
      .setDepth(DEPTH.glow)
      .setVisible(false);
    const circle = this.add
      .circle(def.x, def.y, radius, palette.panel, 1)
      .setDepth(DEPTH.node)
      .setInteractive({ useHandCursor: true });
    const glyph = this.add
      .text(def.x, def.y, def.glyph, {
        fontFamily: fonts.heading,
        fontSize: radius > NODE_RADIUS ? 30 : 22,
        fontStyle: 'bold',
        color: css(palette.uiText),
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.label);
    const name = this.add
      .text(def.x, def.y + radius + 26, def.name, {
        fontFamily: fonts.heading,
        fontSize: 18,
        color: css(palette.uiText),
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.label);
    const sub = this.add
      .text(def.x, def.y + radius + 38, '', {
        fontFamily: fonts.numbers,
        fontSize: 15,
        fontStyle: 'bold',
        align: 'center',
        color: css(palette.uiText),
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.label);

    const node: NodeView = {
      def,
      radius,
      color,
      state: null,
      shownSub: '',
      glow,
      circle,
      glyph,
      name,
      sub,
      pop: 0,
      shake: 0,
    };
    circle.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      this.hovered = node;
      this.fillTooltip();
    });
    circle.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      if (this.hovered === node) this.hovered = null;
      if (this.held === node) this.held = null;
      this.fillTooltip();
    });
    circle.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      // A tap has no hover before it, so the press also shows the tooltip.
      this.hovered = node;
      this.buy(node, true);
      this.held = node;
      this.heldSeconds = 0;
      this.nextRepeat = HOLD_DELAY_SECONDS;
    });
    return node;
  }

  private styleNode(node: NodeView, state: NodeState): void {
    const { circle, glyph, name, sub, glow, color } = node;
    glow.setVisible(state === 'affordable');
    switch (state) {
      case 'locked':
        circle.setFillStyle(palette.background, 1).setStrokeStyle(2, palette.locked, 0.6);
        glyph.setAlpha(0.45);
        name.setAlpha(0.65);
        sub.setColor(css(palette.lockedText)).setAlpha(1);
        break;
      case 'available':
        circle.setFillStyle(palette.panel, 1).setStrokeStyle(2, color, 0.7);
        glyph.setAlpha(0.9);
        name.setAlpha(1);
        sub.setColor(css(palette.uiText)).setAlpha(0.9);
        break;
      case 'affordable':
        circle.setFillStyle(palette.panel, 1).setStrokeStyle(4, color, 1);
        glyph.setAlpha(1);
        name.setAlpha(1);
        sub.setColor(css(palette.shards)).setAlpha(1);
        break;
      case 'maxed':
        circle.setFillStyle(color, 0.35).setStrokeStyle(3, palette.gold, 1);
        glyph.setAlpha(1);
        name.setAlpha(1);
        sub.setColor(css(palette.gold)).setAlpha(1);
        break;
    }
  }

  private drawLink(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    met: boolean,
    color: number,
  ): void {
    this.links.lineStyle(met ? 3 : 2, met ? color : palette.locked, met ? 0.55 : 0.3);
    this.links.lineBetween(x1, y1, x2, y2);
  }

  /** One pip per level under the node; owned levels are lit. */
  private drawPips(node: NodeView, owned: number): void {
    const max = node.def.maxLevel;
    const total = max * PIP_WIDTH + (max - 1) * PIP_GAP;
    const left = node.def.x - total / 2;
    const top = node.def.y + node.radius + 6;
    for (let i = 0; i < max; i++) {
      const lit = i < owned;
      this.pips.fillStyle(lit ? node.color : palette.locked, lit ? 1 : 0.6);
      this.pips.fillRect(left + i * (PIP_WIDTH + PIP_GAP), top, PIP_WIDTH, PIP_HEIGHT);
    }
  }

  /** Buys one level of the node's upgrade, with feedback either way. */
  private buy(node: NodeView, complain: boolean): boolean {
    if (!purchase(game, node.def.id)) {
      if (complain) {
        node.shake = 1;
        playSound('deny');
      }
      return false;
    }
    saveGame();
    node.pop = 1;
    this.runLights(node);
    playSound('buy');
    this.refresh();
    return true;
  }

  private releaseHold(): void {
    this.held = null;
  }

  private createGoAgain(): void {
    const { width, height } = balance.field;
    const x = width - 140;
    const y = height - 54;
    const button = this.add
      .rectangle(x, y, 220, 60, palette.panel, 1)
      .setRounded(12)
      .setStrokeStyle(3, palette.accent, 1)
      .setDepth(DEPTH.ui)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(x, y - 7, 'GO AGAIN', {
        fontFamily: fonts.heading,
        fontSize: 28,
        fontStyle: 'bold',
        color: css(palette.accent),
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.ui);
    this.add
      .text(x, y + 17, 'SPACE or ENTER', {
        fontFamily: fonts.heading,
        fontSize: 13,
        color: css(palette.uiText),
      })
      .setOrigin(0.5)
      .setAlpha(0.6)
      .setDepth(DEPTH.ui);
    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, this.goAgain, this);
  }

  private createTooltip(): void {
    const line = (size: number, color: number, bold: boolean) =>
      this.add
        .text(0, 0, '', {
          fontFamily: fonts.heading,
          fontSize: size,
          fontStyle: bold ? 'bold' : 'normal',
          color: css(color),
          wordWrap: { width: TOOLTIP_WIDTH - TOOLTIP_PAD * 2 },
        })
        .setDepth(DEPTH.tooltip)
        .setVisible(false);
    this.tipBox = this.add
      .rectangle(0, 0, TOOLTIP_WIDTH, 100, palette.hudStrip, 0.97)
      .setOrigin(0)
      .setStrokeStyle(2, palette.accent, 0.8)
      .setDepth(DEPTH.tooltip)
      .setVisible(false);
    this.tipTitle = line(22, palette.accent, true);
    this.tipLevel = line(16, palette.uiText, false).setAlpha(0.8);
    this.tipNow = line(17, palette.uiText, false);
    this.tipNext = line(17, palette.shards, false);
    this.tipCost = line(17, palette.gold, true);
  }

  /** Name, level, current effect, next effect and cost of the hovered node. */
  private fillTooltip(): void {
    const node = this.hovered;
    const lines = [this.tipTitle, this.tipLevel, this.tipNow, this.tipNext, this.tipCost];
    if (!node) {
      this.tipBox.setVisible(false);
      for (const text of lines) text.setVisible(false);
      return;
    }
    const def = node.def;
    const level = game.levels[def.id];
    const state = nodeState(game.levels, game.bank, def.id);

    this.tipTitle.setText(def.name);
    this.tipLevel.setText(`Level ${level} of ${def.maxLevel}`);
    this.tipNow.setText(level > 0 ? `Now: ${def.effect(level)}` : 'Now: nothing yet');
    this.tipNext.setText(
      level < def.maxLevel ? `Next: ${def.effect(level + 1)}` : 'Fully upgraded',
    );
    let costLine = '';
    if (state === 'locked') costLine = `Needs ${requirementText(def.id)}`;
    else if (state !== 'maxed') costLine = `Cost: ${formatNumber(cost(def.id, level))} shards`;
    this.tipCost
      .setText(costLine)
      .setColor(css(state === 'affordable' ? palette.shards : palette.gold));

    let height = TOOLTIP_PAD;
    for (const text of lines) {
      if (text.text.length === 0) continue;
      height += text.height + 4;
    }
    height += TOOLTIP_PAD - 4;

    // Beside the node, on the side with more room, and kept on screen.
    const gap = node.radius + 18;
    const x = def.x < balance.field.width / 2 ? def.x + gap : def.x - gap - TOOLTIP_WIDTH;
    const y = Phaser.Math.Clamp(
      def.y - height / 2,
      TOP_STRIP + 8,
      balance.field.height - height - 8,
    );
    this.tipBox.setPosition(x, y).setSize(TOOLTIP_WIDTH, height).setVisible(true);
    let lineY = y + TOOLTIP_PAD;
    for (const text of lines) {
      const shown = text.text.length > 0;
      text.setVisible(shown);
      if (!shown) continue;
      text.setPosition(x + TOOLTIP_PAD, lineY);
      lineY += text.height + 4;
    }
  }

  private onPrimaryKey(event: KeyboardEvent): void {
    // A key still held from the Results screen must not start a run by auto-repeat.
    if (!event.repeat) this.goAgain();
  }

  private onMuteKey(event: KeyboardEvent): void {
    if (!event.repeat) this.mutedText.setVisible(toggleMuted());
  }

  private onPauseKey(event: KeyboardEvent): void {
    if (event.repeat) return;
    this.held = null;
    this.scene.pause();
    this.scene.launch('Pause', { from: 'Tree' });
  }

  private goAgain(): void {
    saveGame();
    this.scene.start('Run');
  }
}
