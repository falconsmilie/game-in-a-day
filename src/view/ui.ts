import Phaser from 'phaser';
import { toggleMuted } from '../audio/sfx';
import { balance } from '../rules/balance';
import { game } from '../store';
import { css, fonts, palette } from './palette';
import { TEX } from './textures';

/** Depth of the backdrop: under everything a scene draws. */
const BACKDROP_DEPTH = -10;
const PANEL_RADIUS = 16;
const BUTTON_RADIUS = 10;

type TextStyle = Phaser.Types.GameObjects.Text.TextStyle;

/**
 * The four kinds of text in the game. Every Text is made from one of these, so the fonts
 * and weights are chosen in one place.
 */
export const textStyle = {
  /** Screen titles and button labels: Rajdhani bold. */
  heading(size: number, color: number = palette.accent): TextStyle {
    return { fontFamily: fonts.heading, fontSize: size, fontStyle: '700', color: css(color) };
  },
  /** Small capitals over a value, names under a node: Rajdhani semi-bold. */
  label(size: number, color: number = palette.uiText): TextStyle {
    return { fontFamily: fonts.heading, fontSize: size, fontStyle: '600', color: css(color) };
  },
  /** Sentences: Rajdhani medium. */
  body(size: number, color: number = palette.uiText): TextStyle {
    return { fontFamily: fonts.heading, fontSize: size, fontStyle: '500', color: css(color) };
  },
  /** Every number: JetBrains Mono bold. */
  number(size: number, color: number = palette.uiText): TextStyle {
    return { fontFamily: fonts.numbers, fontSize: size, fontStyle: '700', color: css(color) };
  },
};

/** Adds a soft glow in the text's own colour. The padding keeps the glow from being cut off. */
export function withGlow(style: TextStyle, color: number, blur = 18): TextStyle {
  return {
    ...style,
    padding: { x: blur, y: blur },
    shadow: { offsetX: 0, offsetY: 0, color: css(color), blur, fill: true },
  };
}

/**
 * The dark-space background shared by every full screen. `overscan` draws it that many
 * pixels past each edge, for a camera that shakes.
 */
export function addBackdrop(scene: Phaser.Scene, overscan = 0): Phaser.GameObjects.Image {
  const { width, height } = balance.field;
  return scene.add
    .image(width / 2, height / 2, TEX.backdrop)
    .setDisplaySize(width + overscan * 2, height + overscan * 2)
    .setDepth(BACKDROP_DEPTH);
}

/** The strip across the top of the Run and Tree screens, with a thin line under it. */
export function addTopStrip(scene: Phaser.Scene, height: number): Phaser.GameObjects.Rectangle[] {
  const width = balance.field.width;
  return [
    scene.add.rectangle(0, 0, width, height, palette.hudStrip, 0.94).setOrigin(0),
    scene.add.rectangle(0, height - 1, width, 1, palette.accent, 0.25).setOrigin(0),
  ];
}

/**
 * M mutes and unmutes on the scene, as on every screen (SPEC section 3). `after` runs with
 * the new setting, for a scene that shows it.
 */
export function bindMuteKey(scene: Phaser.Scene, after?: (muted: boolean) => void): void {
  const key = `${Phaser.Input.Keyboard.Events.KEY_DOWN}M`;
  scene.input.keyboard?.on(key, (event: KeyboardEvent) => {
    if (event.repeat) return;
    const muted = toggleMuted();
    after?.(muted);
  });
}

/**
 * The keys, bottom left, on a screen with no HUD strip. It also says whether the sound is
 * on, and M is bound here so the line is never out of date.
 */
export function addKeyHint(scene: Phaser.Scene, others = ''): Phaser.GameObjects.Text {
  const line = (muted: boolean) => `M  sound ${muted ? 'off' : 'on'}${others}`;
  const hint = scene.add
    .text(24, balance.field.height - 24, line(game.settings.muted), textStyle.label(15))
    .setOrigin(0, 0.5)
    .setAlpha(0.5);
  bindMuteKey(scene, (muted) => hint.setText(line(muted)));
  return hint;
}

/** A rounded panel centred on (x, y): the frame of the Results, Pause and Win boxes. */
export function addPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
): Phaser.GameObjects.Rectangle {
  return scene.add
    .rectangle(x, y, width, height, palette.hudStrip, 0.96)
    .setRounded(PANEL_RADIUS)
    .setStrokeStyle(2, palette.accent, 0.6);
}

export interface ButtonOptions {
  width: number;
  height: number;
  /** Colour of the label and the outline. */
  color?: number;
  fontSize?: number;
  /** Small text under the label, such as the key that does the same thing. */
  hint?: string;
  /** The main action of a screen gets a heavier outline. */
  primary?: boolean;
  depth?: number;
  onClick: () => void;
}

export interface Button {
  box: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  /** Changes the label, and the colour of the label and outline with it. */
  setLabel(text: string, color?: number): void;
}

/**
 * A rounded button centred on (x, y) that lights up under the pointer. The click is taken
 * on release, so a press that slides off the button does nothing.
 */
export function addButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  options: ButtonOptions,
): Button {
  const { width, height, hint, onClick } = options;
  const primary = options.primary === true;
  const depth = options.depth ?? 0;
  const lineWidth = primary ? 3 : 2;
  const restAlpha = primary ? 0.95 : 0.55;
  let color = options.color ?? (primary ? palette.accent : palette.uiText);
  let hovered = false;

  const box = scene.add
    .rectangle(x, y, width, height, palette.panel, 1)
    .setRounded(BUTTON_RADIUS)
    .setStrokeStyle(lineWidth, color, restAlpha)
    .setDepth(depth)
    .setInteractive({ useHandCursor: true });
  const label = scene.add
    .text(x, hint ? y - 8 : y, text, textStyle.heading(options.fontSize ?? 26, color))
    .setOrigin(0.5)
    .setDepth(depth);
  if (hint) {
    scene.add
      .text(x, y + height / 2 - 14, hint, textStyle.label(13))
      .setOrigin(0.5)
      .setAlpha(0.6)
      .setDepth(depth);
  }

  const restyle = () => {
    box
      .setFillStyle(hovered ? palette.panelHover : palette.panel, 1)
      .setStrokeStyle(lineWidth, color, hovered ? 1 : restAlpha);
  };
  box.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
    hovered = true;
    restyle();
  });
  box.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
    hovered = false;
    restyle();
  });
  box.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, onClick);

  return {
    box,
    label,
    setLabel(next: string, nextColor?: number) {
      if (nextColor !== undefined && nextColor !== color) {
        color = nextColor;
        label.setColor(css(color));
        restyle();
      }
      if (label.text !== next) label.setText(next);
    },
  };
}
