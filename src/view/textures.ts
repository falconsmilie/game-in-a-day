import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS, type CrystalKind, kindIndex } from '../rules/crystals';
import { createRng, nextFloat, nextRange, type Rng } from '../rules/rng';
import { palette } from './palette';

/** Shape variants drawn per crystal kind. */
export const CRYSTAL_VARIANTS = 3;
/** Empty border around a crystal polygon, so its outline is never clipped. */
const CRYSTAL_PAD = 4;
/** The polygon pokes a little past the hit circle so the two cover about the same area. */
const CRYSTAL_OVERDRAW = 1.12;

/**
 * Every texture is drawn at this many times its size in the game, and shown at
 * SPRITE_SCALE, so it stays sharp up to the largest render scale (`balance.render`).
 */
export const TEXTURE_SCALE = 2;
/** Scale that shows a generated texture at its size in the game. */
export const SPRITE_SCALE = 1 / TEXTURE_SCALE;
/** Width of the glow texture, in game pixels. */
export const GLOW_SIZE = 128;

export const TEX = {
  glow: 'glow',
  shard: 'shard',
  spark: 'spark',
  /** A four-point star, for sparkles. */
  glint: 'glint',
  /** A straight line of light, for drone shots. */
  beam: 'beam',
  /** Dark space with faint stars, the size of the whole layout. Drawn at 1x, not TEXTURE_SCALE. */
  backdrop: 'backdrop',
  /** HUD button icons. White, so the HUD can tint them. */
  iconSound: 'icon-sound',
  iconMuted: 'icon-muted',
  iconPause: 'icon-pause',
} as const;

/** Width and height of an icon texture, in game pixels. */
export const ICON_SIZE = 28;

/** Jagged lines of light for Chain Lightning arcs, stretched from the cursor to the target. */
export const BOLT_VARIANTS = 3;
/** Size of a bolt or beam texture, in game pixels. The line runs along the middle. */
export const BOLT_LENGTH = 200;
export const BOLT_HEIGHT = 28;
const BOLT_SEGMENTS = 8;
const BOLT_JITTER = 9;

export function boltTexture(variant: number): string {
  return `bolt-${variant}`;
}

/** Crack overlays for the Core, one more at each HP threshold (SPEC section 6). */
export const CORE_CRACKS = ['core-crack-1', 'core-crack-2', 'core-crack-3'] as const;
const CRACK_LINES = 3;
const CRACK_SEGMENTS = 6;

const BACKDROP_STARS = 170;

export function crystalTexture(kind: number, variant: number): string {
  return `crystal-${CRYSTAL_KINDS[kind].id}-${variant}`;
}

/** A Graphics that draws in game pixels and bakes at TEXTURE_SCALE. */
function pen(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  return scene.make.graphics().scaleCanvas(TEXTURE_SCALE, TEXTURE_SCALE);
}

/** Bakes what `g` drew into a texture of `width` x `height` game pixels. */
function bake(g: Phaser.GameObjects.Graphics, key: string, width: number, height: number): void {
  g.generateTexture(key, Math.ceil(width * TEXTURE_SCALE), Math.ceil(height * TEXTURE_SCALE));
  g.destroy();
}

function shade(color: number, amount: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  const mix = (channel: number) =>
    Math.round(amount >= 0 ? channel + (255 - channel) * amount : channel * (1 + amount));
  return Phaser.Display.Color.GetColor(mix(c.red), mix(c.green), mix(c.blue));
}

/**
 * An irregular convex polygon with 5 to 8 vertices. The vertices sit on a circle at
 * jittered angles, which keeps the shape convex, then the circle is squeezed a little.
 */
function crystalPoints(rng: Rng, radius: number, centre: number): Phaser.Math.Vector2[] {
  const count = 5 + Math.floor(nextRange(rng, 0, 4));
  const stepAngle = Phaser.Math.TAU / count;
  const start = nextRange(rng, 0, Phaser.Math.TAU);
  const squeeze = nextRange(rng, 0.8, 0.95);
  const tilt = nextRange(rng, 0, Math.PI);
  const points: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < count; i++) {
    const angle = start + i * stepAngle + nextRange(rng, -0.28, 0.28) * stepAngle;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius * squeeze;
    points.push(
      new Phaser.Math.Vector2(
        centre + x * Math.cos(tilt) - y * Math.sin(tilt),
        centre + x * Math.sin(tilt) + y * Math.cos(tilt),
      ),
    );
  }
  return points;
}

/** How far a set of points sits toward the top left: the smaller, the more lit it is. */
function lightDistance(points: Phaser.Math.Vector2[]): number {
  let sum = 0;
  for (const p of points) sum += p.x + p.y;
  return sum / points.length;
}

/**
 * One crystal: a gradient-filled polygon split by one facet line into a lit face and a
 * shaded face, with a bright rim and a glint on its most lit corner (SPEC section 7).
 */
function drawCrystal(
  g: Phaser.GameObjects.Graphics,
  def: CrystalKind,
  points: Phaser.Math.Vector2[],
  size: number,
): void {
  const centre = size / 2;
  g.fillLinearGradient(0, 0, size, size, [
    shade(def.color, 0.5),
    { color: def.color, offset: 0.5 },
    shade(def.color, -0.4),
  ]);
  g.fillPoints(points, true);

  // The one inner facet line runs between two vertices that are not neighbours. The face
  // nearer the light is brightened and the other is darkened.
  const half = Math.floor(points.length / 2);
  const faceA = points.slice(0, half + 1);
  const faceB = [...points.slice(half), points[0]];
  const aIsLit = lightDistance(faceA) < lightDistance(faceB);
  g.fillStyle(0xffffff, 0.17);
  g.fillPoints(aIsLit ? faceA : faceB, true);
  g.fillStyle(palette.background, 0.24);
  g.fillPoints(aIsLit ? faceB : faceA, true);

  // A crystal that blasts has a hot centre.
  if (def.blastRadius > 0) {
    const hot = def.radius * 0.5;
    g.fillRadialGradient(centre, centre, 0, hot, [
      { color: 0xfff4c2, alpha: 0.95 },
      { color: 0xffb347, alpha: 0.5, offset: 0.55 },
      { color: def.color, alpha: 0 },
    ]);
    g.fillCircle(centre, centre, hot);
  }
  // The Core has a bright heart.
  if (def.id === 'core') {
    const heart = def.radius * 0.62;
    g.fillRadialGradient(centre, centre, 0, heart, [
      { color: 0xffffff, alpha: 0.9 },
      { color: 0xffffff, alpha: 0.3, offset: 0.45 },
      { color: def.color, alpha: 0 },
    ]);
    g.fillCircle(centre, centre, heart);
  }

  g.lineStyle(1.5, shade(def.color, 0.85), 0.8);
  g.lineBetween(points[0].x, points[0].y, points[half].x, points[half].y);

  // The glint: a sliver on the corner nearest the light.
  let lit = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i].x + points[i].y < points[lit].x + points[lit].y) lit = i;
  }
  const corner = points[lit];
  const before = points[(lit + points.length - 1) % points.length];
  const after = points[(lit + 1) % points.length];
  g.fillStyle(0xffffff, 0.5);
  g.fillTriangle(
    corner.x,
    corner.y,
    corner.x + (before.x - corner.x) * 0.38,
    corner.y + (before.y - corner.y) * 0.38,
    corner.x + (after.x - corner.x) * 0.38,
    corner.y + (after.y - corner.y) * 0.38,
  );

  // A crystal that will not stay has a star on it, so it reads as treasure.
  if (def.lifetime > 0) {
    const star = def.radius * 0.42;
    const sx = centre - def.radius * 0.18;
    const sy = centre - def.radius * 0.18;
    g.fillStyle(0xffffff, 0.92);
    g.fillPoints(starPoints(sx, sy, star, star * 0.24), true);
  }

  g.lineStyle(2, shade(def.color, 0.8), 0.95);
  g.strokePoints(points, true);
}

/** A four-point star centred on (x, y). */
function starPoints(x: number, y: number, outer: number, inner: number): Phaser.Math.Vector2[] {
  const points: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < 8; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    points.push(
      new Phaser.Math.Vector2(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius),
    );
  }
  return points;
}

function drawCrystals(scene: Phaser.Scene): void {
  // A fixed seed: the same shapes on every boot, so screenshots are comparable.
  const rng = createRng(20261222);
  for (let kind = 0; kind < CRYSTAL_KINDS.length; kind++) {
    const def = CRYSTAL_KINDS[kind];
    const radius = def.radius * CRYSTAL_OVERDRAW;
    const size = Math.ceil(radius * 2 + CRYSTAL_PAD * 2);
    for (let variant = 0; variant < CRYSTAL_VARIANTS; variant++) {
      const g = pen(scene);
      drawCrystal(g, def, crystalPoints(rng, radius, size / 2), size);
      bake(g, crystalTexture(kind, variant), size, size);
    }
  }
}

/** The soft glow every crystal sits on. White, so each sprite tints it. */
function drawGlow(scene: Phaser.Scene): void {
  const size = GLOW_SIZE;
  const half = size / 2;
  const g = pen(scene);
  g.fillRadialGradient(half, half, 0, half, [
    { color: 0xffffff, alpha: 0.9 },
    { color: 0xffffff, alpha: 0.42, offset: 0.3 },
    { color: 0xffffff, alpha: 0.12, offset: 0.65 },
    { color: 0xffffff, alpha: 0 },
  ]);
  g.fillCircle(half, half, half);
  bake(g, TEX.glow, size, size);
}

/** A shard piece: a small cut gem, lit from the top. */
function drawShard(scene: Phaser.Scene): void {
  const g = pen(scene);
  const top = new Phaser.Math.Vector2(7, 0);
  const right = new Phaser.Math.Vector2(14, 8);
  const bottom = new Phaser.Math.Vector2(7, 16);
  const left = new Phaser.Math.Vector2(0, 8);
  g.fillLinearGradient(0, 0, 0, 16, [0xffffff, palette.shards, shade(palette.shards, -0.35)]);
  g.fillPoints([top, right, bottom, left], true);
  g.fillStyle(0xffffff, 0.35);
  g.fillPoints([top, left, bottom], true);
  bake(g, TEX.shard, 14, 16);
}

/** White, so one emitter can be tinted to any crystal colour. */
function drawSpark(scene: Phaser.Scene): void {
  const g = pen(scene);
  g.fillStyle(0xffffff, 1);
  g.fillTriangle(0, 10, 5, 0, 10, 10);
  bake(g, TEX.spark, 10, 10);
}

/** A four-point star. White, so the emitter can tint it. */
function drawGlint(scene: Phaser.Scene): void {
  const g = pen(scene);
  g.fillStyle(0xffffff, 1);
  g.fillPoints(starPoints(8, 8, 8, 2.4), true);
  bake(g, TEX.glint, 16, 16);
}

/** A line of light with a soft edge: a wide faint stroke under a thin bright one. */
function strokeLight(g: Phaser.GameObjects.Graphics, points: Phaser.Math.Vector2[]): void {
  g.lineStyle(9, 0xffffff, 0.16);
  g.strokePoints(points, false);
  g.lineStyle(4.5, 0xffffff, 0.45);
  g.strokePoints(points, false);
  g.lineStyle(1.8, 0xffffff, 1);
  g.strokePoints(points, false);
}

/** The arc and beam textures. White, so each use can tint them. */
function drawBolts(scene: Phaser.Scene): void {
  const rng = createRng(320);
  const mid = BOLT_HEIGHT / 2;
  const segment = BOLT_LENGTH / BOLT_SEGMENTS;
  for (let variant = 0; variant < BOLT_VARIANTS; variant++) {
    const points: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= BOLT_SEGMENTS; i++) {
      // Both ends sit on the middle line, so the bolt meets the cursor and the target.
      const end = i === 0 || i === BOLT_SEGMENTS;
      const shift = end ? 0 : nextRange(rng, -segment / 3, segment / 3);
      const jitter = end ? 0 : nextRange(rng, -BOLT_JITTER, BOLT_JITTER);
      points.push(new Phaser.Math.Vector2(segment * i + shift, mid + jitter));
    }
    const g = pen(scene);
    strokeLight(g, points);
    bake(g, boltTexture(variant), BOLT_LENGTH, BOLT_HEIGHT);
  }
  const g = pen(scene);
  strokeLight(g, [new Phaser.Math.Vector2(0, mid), new Phaser.Math.Vector2(BOLT_LENGTH, mid)]);
  bake(g, TEX.beam, BOLT_LENGTH, BOLT_HEIGHT);
}

/** Jagged dark lines from near the centre of the Core to near its rim. */
function drawCoreCracks(scene: Phaser.Scene): void {
  const core = CRYSTAL_KINDS[kindIndex('core')];
  if (!core) return;
  const size = Math.ceil(core.radius * 2);
  const centre = size / 2;
  const rng = createRng(75000);
  for (const key of CORE_CRACKS) {
    const g = pen(scene);
    for (let line = 0; line < CRACK_LINES; line++) {
      const angle = nextRange(rng, 0, Phaser.Math.TAU);
      const points: Phaser.Math.Vector2[] = [];
      for (let i = 0; i <= CRACK_SEGMENTS; i++) {
        const along = core.radius * (0.1 + (0.75 * i) / CRACK_SEGMENTS);
        const bend = angle + nextRange(rng, -0.22, 0.22);
        points.push(
          new Phaser.Math.Vector2(centre + Math.cos(bend) * along, centre + Math.sin(bend) * along),
        );
      }
      // A dark crack with a thin light edge, so it shows on the bright heart of the Core.
      g.lineStyle(5, 0xffffff, 0.25);
      g.strokePoints(points, false);
      g.lineStyle(3, palette.background, 0.9);
      g.strokePoints(points, false);
    }
    bake(g, key, size, size);
  }
}

/**
 * The background of every screen: dark space, a little lighter toward the middle, with
 * faint stars. Everything in it is soft, so it is drawn at 1x to save texture memory.
 */
function drawBackdrop(scene: Phaser.Scene): void {
  const { width, height } = balance.field;
  const g = scene.make.graphics();
  g.fillRadialGradient(width / 2, height * 0.55, 0, width * 0.62, [
    0x151b40,
    { color: 0x0f1330, offset: 0.5 },
    palette.background,
  ]);
  g.fillRect(0, 0, width, height);
  const rng = createRng(7);
  for (let i = 0; i < BACKDROP_STARS; i++) {
    const x = nextRange(rng, 0, width);
    const y = nextRange(rng, 0, height);
    // Mostly tiny and dim, with a few brighter ones.
    const bright = nextFloat(rng) ** 3;
    g.fillStyle(nextFloat(rng) < 0.3 ? palette.accent : palette.uiText, 0.12 + 0.4 * bright);
    g.fillCircle(x, y, 0.6 + 0.9 * bright);
  }
  g.generateTexture(TEX.backdrop, width, height);
  g.destroy();
}

/** The body of a loudspeaker, shared by the sound and muted icons. */
function drawSpeaker(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xffffff, 1);
  g.fillPoints(
    [
      new Phaser.Math.Vector2(4, 11),
      new Phaser.Math.Vector2(9, 11),
      new Phaser.Math.Vector2(15, 6),
      new Phaser.Math.Vector2(15, 22),
      new Phaser.Math.Vector2(9, 17),
      new Phaser.Math.Vector2(4, 17),
    ],
    true,
  );
}

function drawIcons(scene: Phaser.Scene): void {
  // Sound on: the speaker and two waves.
  let g = pen(scene);
  drawSpeaker(g);
  g.lineStyle(2, 0xffffff, 1);
  for (const radius of [4.5, 8.5]) {
    g.beginPath();
    g.arc(16, 14, radius, -Math.PI / 4, Math.PI / 4);
    g.strokePath();
  }
  bake(g, TEX.iconSound, ICON_SIZE, ICON_SIZE);

  // Muted: the speaker and a cross.
  g = pen(scene);
  drawSpeaker(g);
  g.lineStyle(2.2, 0xffffff, 1);
  g.lineBetween(18.5, 10, 25.5, 18);
  g.lineBetween(25.5, 10, 18.5, 18);
  bake(g, TEX.iconMuted, ICON_SIZE, ICON_SIZE);

  // Pause: two bars.
  g = pen(scene);
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(7.5, 6, 5, 16, 1.5);
  g.fillRoundedRect(15.5, 6, 5, 16, 1.5);
  bake(g, TEX.iconPause, ICON_SIZE, ICON_SIZE);
}

/** Draws every texture the game uses. Called once, from the Boot scene. */
export function generateTextures(scene: Phaser.Scene): void {
  drawCrystals(scene);
  drawGlow(scene);
  drawShard(scene);
  drawSpark(scene);
  drawGlint(scene);
  drawBolts(scene);
  drawCoreCracks(scene);
  drawBackdrop(scene);
  drawIcons(scene);
}
