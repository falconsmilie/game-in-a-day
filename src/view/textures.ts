import Phaser from 'phaser';
import { CRYSTAL_KINDS, kindIndex } from '../rules/crystals';
import { createRng, nextRange, type Rng } from '../rules/rng';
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
} as const;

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

function drawCrystals(scene: Phaser.Scene): void {
  // A fixed seed: the same shapes on every boot, so screenshots are comparable.
  const rng = createRng(20261222);
  for (let kind = 0; kind < CRYSTAL_KINDS.length; kind++) {
    const def = CRYSTAL_KINDS[kind];
    const radius = def.radius * CRYSTAL_OVERDRAW;
    const size = Math.ceil(radius * 2 + CRYSTAL_PAD * 2);
    const centre = size / 2;
    for (let variant = 0; variant < CRYSTAL_VARIANTS; variant++) {
      const points = crystalPoints(rng, radius, centre);
      const g = pen(scene);
      g.fillLinearGradient(0, 0, size, size, [
        shade(def.color, 0.55),
        { color: def.color, offset: 0.45 },
        shade(def.color, -0.45),
      ]);
      g.fillPoints(points, true);

      // One inner facet line between two vertices that are not neighbours.
      const from = points[0];
      const to = points[Math.floor(points.length / 2)];
      g.lineStyle(1.5, shade(def.color, 0.7), 0.55);
      g.lineBetween(from.x, from.y, to.x, to.y);

      g.lineStyle(2, shade(def.color, 0.75), 0.95);
      g.strokePoints(points, true);
      bake(g, crystalTexture(kind, variant), size, size);
    }
  }
}

function drawGlow(scene: Phaser.Scene): void {
  const size = GLOW_SIZE;
  const half = size / 2;
  const g = pen(scene);
  g.fillRadialGradient(half, half, 0, half, [
    { color: 0xffffff, alpha: 0.85 },
    { color: 0xffffff, alpha: 0.3, offset: 0.4 },
    { color: 0xffffff, alpha: 0 },
  ]);
  g.fillCircle(half, half, half);
  bake(g, TEX.glow, size, size);
}

function drawShard(scene: Phaser.Scene): void {
  const g = pen(scene);
  g.fillLinearGradient(0, 0, 0, 16, [0xffffff, palette.shards]);
  g.fillPoints(
    [
      new Phaser.Math.Vector2(7, 0),
      new Phaser.Math.Vector2(14, 8),
      new Phaser.Math.Vector2(7, 16),
      new Phaser.Math.Vector2(0, 8),
    ],
    true,
  );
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
  g.fillPoints(
    [
      new Phaser.Math.Vector2(8, 0),
      new Phaser.Math.Vector2(9.8, 6.2),
      new Phaser.Math.Vector2(16, 8),
      new Phaser.Math.Vector2(9.8, 9.8),
      new Phaser.Math.Vector2(8, 16),
      new Phaser.Math.Vector2(6.2, 9.8),
      new Phaser.Math.Vector2(0, 8),
      new Phaser.Math.Vector2(6.2, 6.2),
    ],
    true,
  );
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
  for (let variant = 0; variant < BOLT_VARIANTS; variant++) {
    const points: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= BOLT_SEGMENTS; i++) {
      // Both ends sit on the middle line, so the bolt meets the cursor and the target.
      const end = i === 0 || i === BOLT_SEGMENTS;
      const along = (BOLT_LENGTH * i) / BOLT_SEGMENTS;
      const shift = end
        ? 0
        : nextRange(rng, -BOLT_LENGTH / BOLT_SEGMENTS / 3, BOLT_LENGTH / BOLT_SEGMENTS / 3);
      points.push(
        new Phaser.Math.Vector2(
          along + shift,
          mid + (end ? 0 : nextRange(rng, -BOLT_JITTER, BOLT_JITTER)),
        ),
      );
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
    g.lineStyle(3, palette.background, 0.85);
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
      g.strokePoints(points, false);
    }
    bake(g, key, size, size);
  }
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
}
