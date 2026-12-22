import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS } from '../rules/crystals';
import { formatDamage } from '../rules/format';
import { MAX_CRYSTALS, MAX_PIECES, type RunState } from '../rules/run';
import { NUMBER_FONT, NUMBER_FONT_GOLD, NUMBER_SPACING, numberSize } from './numberFont';
import { palette } from './palette';
import {
  BOLT_HEIGHT,
  BOLT_VARIANTS,
  boltTexture,
  CORE_CRACKS,
  CRYSTAL_VARIANTS,
  crystalTexture,
  GLOW_SIZE,
  SPRITE_SCALE,
  TEX,
} from './textures';

const RING_POOL = 24;
/** Chain Lightning arcs and drone shots. */
const BOLT_POOL = 16;
/** Short glows: a shatter, a pickup, a Gilded spawn, the Core. */
const FLARE_POOL = 32;
/** Hard cap on damage numbers (SPEC section 13). */
const NUMBER_POOL = 40;
const MAX_DRONES = 8;
/** Radians per second the drones circle the cursor at. */
const DRONE_SPIN = 2.4;
/** The Core shows one more crack below each of these shares of its HP (SPEC section 6). */
const CRACK_BELOW = [0.75, 0.5, 0.25];
/** Rings are drawn once at this radius and scaled, so no geometry is rebuilt per frame. */
const RING_BASE_RADIUS = 100;
const GLOW_SPREAD = 3.4;
/** A glow breathes between these two alphas; one that blasts breathes faster. */
const GLOW_ALPHA = 0.46;
const GLOW_BREATH = 0.1;
const GLOW_BREATH_SPEED = 2.2;
const GLOW_BREATH_SPEED_HOT = 7;
/** Colours once round the hue wheel, for a crystal that shimmers (SPEC section 7). */
const HUE_STEPS = 96;
const HUE_SECONDS = 6;
/** Pale on the crystal, so it stays near white; stronger on its glow. */
const HUE_BODY = hueWheel(0.3);
const HUE_GLOW = hueWheel(0.7);

function hueWheel(saturation: number): number[] {
  const colors: number[] = [];
  for (let i = 0; i < HUE_STEPS; i++) {
    colors.push(Phaser.Display.Color.HSVToRGB(i / HUE_STEPS, saturation, 1).color);
  }
  return colors;
}
const SWEEP_SECONDS = 0.45;
/**
 * Hard cap on live particles (SPEC section 13), shared out between the three emitters:
 * shatter sparks, sparkles, and the Core explosion.
 */
const MAX_SPARKS = 390;
const MAX_GLINTS = 60;
const MAX_BOOM = 150;
/** A pulled piece stretches toward the cursor: one more length per this much speed. */
const STREAK_SPEED = 380;
const STREAK_MAX = 4;
/** A damage number rises this far over its life. */
const NUMBER_RISE = 42;
const NUMBER_PX = 18;
const NUMBER_CRIT_PX = 28;
/** Seconds of slowed view time after the Core breaks at which a smaller blast goes off. */
const AFTERSHOCKS = [0.07, 0.15, 0.24, 0.34];

const DEPTH = {
  glow: 0,
  crystal: 1,
  crack: 1.5,
  piece: 2,
  flare: 2.5,
  spark: 3,
  ring: 4,
  bolt: 4,
  cursor: 5,
  dim: 6,
  sweep: 7,
  number: 8,
};

/** How many cracks the Core shows with this much HP left: 0 to 3. */
export function coreCrackStage(hp: number, maxHp: number): number {
  let stage = 0;
  for (let i = 0; i < CRACK_BELOW.length; i++) {
    if (hp <= maxHp * CRACK_BELOW[i]) stage = i + 1;
  }
  return stage;
}

/**
 * Draws the playfield from the run state. Every object is created once here and reused:
 * sprite `i` always shows crystal slot `i` or piece slot `i`.
 */
export class FieldView {
  private readonly glows: Phaser.GameObjects.Image[] = [];
  private readonly bodies: Phaser.GameObjects.Image[] = [];
  private readonly pieces: Phaser.GameObjects.Image[] = [];
  /** 1 while piece `i` is drawn stretched toward the cursor. */
  private readonly streaking = new Uint8Array(MAX_PIECES);
  /** Seconds of white flash and of squash left, per crystal slot. */
  private readonly flash = new Float32Array(MAX_CRYSTALS);
  private readonly squash = new Float32Array(MAX_CRYSTALS);
  /** The scale each crystal and its glow were last given, so a crystal at rest is left alone. */
  private readonly bodyScale = new Float64Array(MAX_CRYSTALS);
  private readonly glowScale = new Float64Array(MAX_CRYSTALS);

  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly glints: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly boom: Phaser.GameObjects.Particles.ParticleEmitter;

  private readonly rings: Phaser.GameObjects.Arc[] = [];
  private readonly ringAge = new Float32Array(RING_POOL);
  private readonly ringLife = new Float32Array(RING_POOL);
  private readonly ringRadius = new Float32Array(RING_POOL);

  private readonly bolts: Phaser.GameObjects.Image[] = [];
  private readonly boltLeft = new Float32Array(BOLT_POOL);
  private readonly boltLife = new Float32Array(BOLT_POOL);
  private nextBolt = 0;

  private readonly flares: Phaser.GameObjects.Image[] = [];
  private readonly flareAge = new Float32Array(FLARE_POOL);
  private readonly flareLife = new Float32Array(FLARE_POOL);
  private readonly flareScale = new Float32Array(FLARE_POOL);
  private readonly flareAlpha = new Float32Array(FLARE_POOL);
  private nextFlare = 0;

  private readonly numbers: Phaser.GameObjects.BitmapText[] = [];
  /**
   * Each number sits in a container, and the container is what moves, grows and fades. A
   * BitmapText measures its text again whenever its own scale changes, building new arrays
   * each time: 13 kB a frame with 40 numbers popping (the Milestone 4 allocation profile).
   */
  private readonly numberBoxes: Phaser.GameObjects.Container[] = [];
  /** Seconds a number has been up; its life is 0 while it is free. */
  private readonly numberAge = new Float32Array(NUMBER_POOL);
  private readonly numberLife = new Float32Array(NUMBER_POOL);
  private readonly numberX = new Float32Array(NUMBER_POOL);
  private readonly numberY = new Float32Array(NUMBER_POOL);
  private readonly numberDrift = new Float32Array(NUMBER_POOL);
  private readonly numberCrit = new Uint8Array(NUMBER_POOL);

  private readonly drones: Phaser.GameObjects.Arc[] = [];
  private readonly cracks: Phaser.GameObjects.Image[] = [];

  /** Low quality halves particle counts (SPEC section 13). The Run scene sets this. */
  lowQuality = false;

  private readonly cursorRing: Phaser.GameObjects.Arc;
  private readonly cursorDot: Phaser.GameObjects.Arc;
  private readonly dim: Phaser.GameObjects.Rectangle;

  private readonly cursorGlow: Phaser.GameObjects.Image;

  /** Pulse radius the cursor ring was last styled for. */
  private cursorRadius = -1;
  /** Seconds of view time, for the glow breathing and the hue cycle. */
  private clock = 0;

  private sweeping = false;
  private sweepTime = 0;
  private sweepTargetX = 0;
  private sweepTargetY = 0;
  private readonly sweepFromX = new Float32Array(MAX_PIECES);
  private readonly sweepFromY = new Float32Array(MAX_PIECES);

  /** The Core explosion: view seconds since it began, or -1. */
  private breakClock = -1;
  private breakX = 0;
  private breakY = 0;
  private breakColor = 0xffffff;
  private breakRadius = 0;
  private nextAftershock = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    for (let i = 0; i < MAX_CRYSTALS; i++) {
      const glow = scene.add
        .image(0, 0, TEX.glow)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.5)
        .setDepth(DEPTH.glow)
        .setVisible(false);
      const body = scene.add
        .image(0, 0, crystalTexture(0, 0))
        .setDepth(DEPTH.crystal)
        .setVisible(false);
      this.glows.push(glow);
      this.bodies.push(body);
    }
    for (let i = 0; i < MAX_PIECES; i++) {
      this.pieces.push(
        scene.add
          .image(0, 0, TEX.shard)
          .setScale(SPRITE_SCALE)
          .setRotation(i * 0.7)
          .setDepth(DEPTH.piece)
          .setVisible(false),
      );
    }
    for (let i = 0; i < RING_POOL; i++) {
      this.rings.push(
        scene.add.circle(0, 0, RING_BASE_RADIUS).setDepth(DEPTH.ring).setVisible(false),
      );
    }
    for (let i = 0; i < BOLT_POOL; i++) {
      this.bolts.push(
        scene.add
          .image(0, 0, TEX.beam)
          // Anchored at its start, so it can be turned and stretched to reach a target.
          .setOrigin(0, 0.5)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(DEPTH.bolt)
          .setVisible(false),
      );
    }
    for (let i = 0; i < FLARE_POOL; i++) {
      this.flares.push(
        scene.add
          .image(0, 0, TEX.glow)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(DEPTH.flare)
          .setVisible(false),
      );
    }
    for (let i = 0; i < NUMBER_POOL; i++) {
      const text = scene.add
        .bitmapText(0, 0, NUMBER_FONT, '', numberSize(NUMBER_PX))
        .setOrigin(0.5)
        .setLetterSpacing(NUMBER_SPACING);
      this.numbers.push(text);
      this.numberBoxes.push(
        scene.add.container(0, 0, text).setDepth(DEPTH.number).setVisible(false),
      );
    }
    for (const key of CORE_CRACKS) {
      this.cracks.push(scene.add.image(0, 0, key).setDepth(DEPTH.crack).setVisible(false));
    }
    for (let i = 0; i < MAX_DRONES; i++) {
      this.drones.push(
        scene.add
          .circle(0, 0, 6, palette.accent, 1)
          .setStrokeStyle(2, 0xffffff, 0.9)
          .setDepth(DEPTH.cursor)
          .setVisible(false),
      );
    }

    // One emitter for every shatter: it is re-tinted and fired as a burst each time.
    this.sparks = scene.add
      .particles(0, 0, TEX.spark, {
        emitting: false,
        speed: { min: 90, max: 300 },
        lifespan: { min: 260, max: 520 },
        scale: { start: SPRITE_SCALE, end: 0 },
        rotate: { min: 0, max: 360 },
        blendMode: Phaser.BlendModes.ADD,
        maxAliveParticles: MAX_SPARKS,
      })
      .setDepth(DEPTH.spark);
    // Slow four-point stars: the sparkle of a Gilded crystal.
    this.glints = scene.add
      .particles(0, 0, TEX.glint, {
        emitting: false,
        speed: { min: 25, max: 130 },
        lifespan: { min: 380, max: 760 },
        scale: { start: SPRITE_SCALE * 1.3, end: 0 },
        rotate: { min: 0, max: 90 },
        blendMode: Phaser.BlendModes.ADD,
        maxAliveParticles: MAX_GLINTS,
      })
      .setDepth(DEPTH.spark);
    // Fast, long-lived pieces: the Core explosion.
    this.boom = scene.add
      .particles(0, 0, TEX.spark, {
        emitting: false,
        speed: { min: 140, max: 680 },
        lifespan: { min: 700, max: 1500 },
        scale: { start: SPRITE_SCALE * 1.7, end: 0 },
        rotate: { min: 0, max: 360 },
        blendMode: Phaser.BlendModes.ADD,
        maxAliveParticles: MAX_BOOM,
      })
      .setDepth(DEPTH.spark);

    this.cursorGlow = scene.add
      .image(0, 0, TEX.glow)
      .setTint(palette.accent)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.55)
      .setScale((36 / GLOW_SIZE) * SPRITE_SCALE)
      .setDepth(DEPTH.cursor);
    this.cursorRing = scene.add
      .circle(0, 0, RING_BASE_RADIUS)
      .setStrokeStyle(2, palette.accent, 0.35)
      .setDepth(DEPTH.cursor);
    this.cursorDot = scene.add.circle(0, 0, 4, palette.accent, 1).setDepth(DEPTH.cursor);

    const { width, height, hudHeight } = balance.field;
    this.dim = scene.add
      .rectangle(0, hudHeight, width, height - hudHeight, 0x000000, 1)
      .setOrigin(0)
      .setAlpha(0)
      .setDepth(DEPTH.dim)
      .setVisible(false);

    layer.add(this.glows);
    layer.add(this.bodies);
    layer.add(this.pieces);
    layer.add(this.rings);
    layer.add(this.bolts);
    layer.add(this.flares);
    layer.add(this.numberBoxes);
    layer.add(this.drones);
    layer.add(this.cracks);
    layer.add([this.sparks, this.glints, this.boom]);
    layer.add([this.cursorGlow, this.cursorRing, this.cursorDot, this.dim]);
  }

  /** Live particles across every emitter, for the debug hook. */
  get particleCount(): number {
    return (
      this.sparks.getAliveParticleCount() +
      this.glints.getAliveParticleCount() +
      this.boom.getAliveParticleCount()
    );
  }

  /** Damage numbers on screen, for the debug hook. */
  get numberCount(): number {
    let n = 0;
    for (let i = 0; i < NUMBER_POOL; i++) {
      if (this.numberLife[i] > 0) n++;
    }
    return n;
  }

  /** Slows or speeds every particle. The Run scene scales its own `dt` to match. */
  setTimeScale(scale: number): void {
    this.sparks.timeScale = scale;
    this.glints.timeScale = scale;
    this.boom.timeScale = scale;
  }

  /** Shows the crystal that now occupies `slot`. */
  showCrystal(slot: number, kind: number, id: number, x: number, y: number): void {
    const def = CRYSTAL_KINDS[kind];
    this.bodies[slot]
      .setTexture(crystalTexture(kind, id % CRYSTAL_VARIANTS))
      .setPosition(x, y)
      // A stable, different angle per crystal so a field never looks stamped.
      .setRotation(id * 2.4)
      .setScale(0)
      .clearTint()
      .setVisible(true);
    this.flash[slot] = 0;
    this.squash[slot] = 0;
    this.bodyScale[slot] = 0;
    this.glowScale[slot] = 0;
    this.glows[slot].setPosition(x, y).setTint(def.color).setScale(0).setVisible(true);
  }

  hideCrystal(slot: number): void {
    this.bodies[slot].setVisible(false);
    this.glows[slot].setVisible(false);
  }

  /** A hit: the crystal flashes white and squashes. */
  hitCrystal(slot: number): void {
    this.bodies[slot].setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.flash[slot] = balance.feel.hitFlashSeconds;
    this.squash[slot] = balance.feel.squashSeconds;
  }

  /** A shatter: the crystal goes, and a burst of particles in its colour takes its place. */
  shatter(slot: number, kind: number, x: number, y: number): void {
    const def = CRYSTAL_KINDS[kind];
    const feel = balance.feel;
    this.hideCrystal(slot);
    this.burst(
      x,
      y,
      def.color,
      Phaser.Math.Between(feel.shatterParticlesMin, feel.shatterParticlesMax),
    );
    this.flare(x, y, def.radius * 2.4, 0.16, def.color, 0.7);
  }

  /** `count` particles in one colour, halved on Low quality. */
  burst(x: number, y: number, color: number, count: number): void {
    this.sparks.setParticleTint(color);
    this.sparks.explode(this.lowQuality ? Math.ceil(count / 2) : count, x, y);
  }

  /**
   * Fires every emitter up to its cap, or half of it on Low quality, so the particle
   * budget of SPEC section 13 is in use. For the worst-case scene of the debug hook.
   */
  fillParticles(x: number, y: number): void {
    const share = this.lowQuality ? 0.5 : 1;
    const sparks = Math.floor(MAX_SPARKS * share) - this.sparks.getAliveParticleCount();
    if (sparks > 0) this.sparks.explode(sparks, x, y);
    const glints = Math.floor(MAX_GLINTS * share) - this.glints.getAliveParticleCount();
    if (glints > 0) this.glints.explode(glints, x, y);
    const boom = Math.floor(MAX_BOOM * share) - this.boom.getAliveParticleCount();
    if (boom > 0) this.boom.explode(boom, x, y);
  }

  /** A Gilded crystal appeared: a sparkle of small stars and a brief glow. */
  sparkle(x: number, y: number, color: number): void {
    const count = balance.feel.gildedSparkles;
    this.glints.setParticleTint(color);
    this.glints.explode(this.lowQuality ? Math.ceil(count / 2) : count, x, y);
    this.flare(x, y, 70, 0.4, color, 0.8);
  }

  /** A glow that swells to `radius` and fades over `seconds`. */
  flare(x: number, y: number, radius: number, seconds: number, color: number, alpha: number): void {
    const i = this.nextFlare;
    this.nextFlare = (i + 1) % FLARE_POOL;
    const scale = ((radius * 2) / GLOW_SIZE) * SPRITE_SCALE;
    this.flareAge[i] = 0;
    this.flareLife[i] = seconds;
    this.flareScale[i] = scale;
    this.flareAlpha[i] = alpha;
    this.flares[i]
      .setPosition(x, y)
      .setTint(color)
      .setScale(scale * 0.5)
      .setAlpha(alpha)
      .setVisible(true);
  }

  /** A floating damage number. A crit is larger and gold. */
  damageNumber(x: number, y: number, damage: number, crit: boolean): void {
    let pick = -1;
    let oldest = -1;
    for (let i = 0; i < NUMBER_POOL; i++) {
      if (this.numberLife[i] <= 0) {
        pick = i;
        break;
      }
      // Only a crit may take a slot that is still in use, and it takes an ordinary number first.
      if (!crit || this.numberCrit[i] === 1) continue;
      if (oldest < 0 || this.numberAge[i] > this.numberAge[oldest]) oldest = i;
    }
    if (pick < 0) pick = oldest;
    if (pick < 0) return;

    this.numberAge[pick] = 0;
    this.numberLife[pick] = balance.feel.damageNumberSeconds * (crit ? 1.3 : 1);
    this.numberX[pick] = x + Phaser.Math.Between(-10, 10);
    this.numberY[pick] = y;
    this.numberDrift[pick] = Phaser.Math.Between(-14, 14);
    this.numberCrit[pick] = crit ? 1 : 0;
    this.numbers[pick]
      .setFont(crit ? NUMBER_FONT_GOLD : NUMBER_FONT, numberSize(crit ? NUMBER_CRIT_PX : NUMBER_PX))
      .setText(formatDamage(damage));
    this.numberBoxes[pick].setPosition(this.numberX[pick], y).setAlpha(1).setVisible(true);
  }

  /** Shows every crystal already on the field, for the start of a run. */
  showAll(state: RunState): void {
    for (let slot = 0; slot < MAX_CRYSTALS; slot++) {
      const c = state.crystals[slot];
      if (c.active) this.showCrystal(slot, c.kind, c.id, c.x, c.y);
    }
  }

  /** A ring that grows from the centre to `radius` and fades over `seconds`. */
  ring(x: number, y: number, radius: number, seconds: number, color: number, width: number): void {
    let pick = 0;
    for (let i = 0; i < RING_POOL; i++) {
      if (!this.rings[i].visible) {
        pick = i;
        break;
      }
      // All busy: reuse the one closest to finishing.
      if (this.ringAge[i] / this.ringLife[i] > this.ringAge[pick] / this.ringLife[pick]) pick = i;
    }
    this.ringAge[pick] = 0;
    this.ringLife[pick] = seconds;
    this.ringRadius[pick] = radius;
    this.rings[pick]
      .setPosition(x, y)
      // The stroke scales with the ring, so set it for the final size.
      .setStrokeStyle((width * RING_BASE_RADIUS) / radius, color, 1)
      .setScale(0.2)
      .setAlpha(1)
      .setVisible(true);
  }

  /** A Chain Lightning arc: a jagged line of light that shows for `seconds`. */
  arc(x1: number, y1: number, x2: number, y2: number, color: number, seconds: number): void {
    this.line(
      boltTexture(Phaser.Math.Between(0, BOLT_VARIANTS - 1)),
      x1,
      y1,
      x2,
      y2,
      color,
      seconds,
    );
  }

  /** A shot from drone `index`, wherever it is on its circle right now, to a crystal. */
  droneShot(index: number, x: number, y: number, seconds: number): void {
    const drone = this.drones[index % MAX_DRONES];
    this.line(TEX.beam, drone.x, drone.y, x, y, 0xffffff, seconds);
  }

  private line(
    texture: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: number,
    seconds: number,
  ): void {
    const i = this.nextBolt;
    this.nextBolt = (i + 1) % BOLT_POOL;
    this.boltLeft[i] = seconds;
    this.boltLife[i] = seconds;
    const dx = x2 - x1;
    const dy = y2 - y1;
    this.bolts[i]
      .setTexture(texture)
      .setPosition(x1, y1)
      .setRotation(Math.atan2(dy, dx))
      .setDisplaySize(Math.max(1, Math.sqrt(dx * dx + dy * dy)), BOLT_HEIGHT)
      // Mirrored half the time, so two arcs to the same crystal differ.
      .setFlipY(Math.random() < 0.5)
      .setTint(color)
      .setAlpha(1)
      .setVisible(true);
  }

  /** The Core lost another quarter of its HP: chips fly off and it glows. */
  coreCrack(x: number, y: number, color: number, radius: number): void {
    this.burst(x, y, color, 24);
    this.flare(x, y, radius * 1.8, 0.35, color, 0.8);
    this.ring(x, y, radius * 1.5, 0.3, color, 4);
  }

  /** The Core broke: its cracks go and a large explosion plays out in slow motion. */
  coreBreak(x: number, y: number, color: number, radius: number): void {
    for (const crack of this.cracks) crack.setVisible(false);
    const total = balance.feel.coreBreakParticles * (this.lowQuality ? 0.5 : 1);
    this.breakClock = 0;
    this.breakX = x;
    this.breakY = y;
    this.breakColor = color;
    this.breakRadius = radius;
    this.nextAftershock = 0;

    this.sparks.setParticleTint(color);
    this.sparks.explode(Math.ceil(total * 0.4), x, y);
    this.boom.setParticleTint(0xffffff);
    this.boom.explode(Math.ceil(total * 0.35), x, y);
    this.flare(x, y, radius * 4, 0.6, 0xffffff, 1);
    this.ring(x, y, radius * 4.5, 0.6, 0xffffff, 9);
    this.ring(x, y, radius * 2.8, 0.45, color, 6);
  }

  /**
   * The run is over: loose pieces fly to the shard counter. At time-up the field dims as
   * well; after a Core break it stays bright, so the explosion is not drawn under a shade.
   */
  beginSweep(targetX: number, targetY: number, dim: boolean): void {
    this.sweeping = true;
    this.sweepTime = 0;
    this.sweepTargetX = targetX;
    this.sweepTargetY = targetY;
    for (let i = 0; i < MAX_PIECES; i++) {
      const sprite = this.pieces[i];
      this.sweepFromX[i] = sprite.x;
      this.sweepFromY[i] = sprite.y;
      if (sprite.visible) sprite.setDepth(DEPTH.sweep);
    }
    this.cursorGlow.setVisible(false);
    this.cursorRing.setVisible(false);
    this.cursorDot.setVisible(false);
    for (let i = 0; i < MAX_DRONES; i++) this.drones[i].setVisible(false);
    this.dim.setVisible(dim);
  }

  /** 0 to 1 through the time-up sweep; 0 before it starts. */
  get sweepProgress(): number {
    return this.sweeping ? Math.min(this.sweepTime / SWEEP_SECONDS, 1) : 0;
  }

  update(state: RunState, dt: number, cursorX: number, cursorY: number): void {
    this.clock += dt;
    this.updateRings(dt);
    this.updateBolts(dt);
    this.updateFlares(dt);
    this.updateNumbers(dt);
    this.updateBreak(dt);
    // The field is frozen once the run has ended, but a flash in progress still finishes.
    this.updateCrystals(state, dt);
    this.updateCracks(state);
    if (this.sweeping) {
      this.updateSweep(dt);
      return;
    }
    this.updatePieces(state, cursorX, cursorY);
    const radius = state.stats.pulseRadius;
    if (radius !== this.cursorRadius) {
      // The stroke scales with the ring, so restyle it to stay 2 px at any radius.
      this.cursorRadius = radius;
      this.cursorRing
        .setScale(radius / RING_BASE_RADIUS)
        .setStrokeStyle((2 * RING_BASE_RADIUS) / radius, palette.accent, 0.35);
    }
    this.cursorGlow.setPosition(cursorX, cursorY);
    this.cursorRing.setPosition(cursorX, cursorY);
    this.cursorDot.setPosition(cursorX, cursorY);

    // Drones circle the cursor, evenly spaced. Game time drives the spin, so they stop
    // with the game.
    const drones = Math.min(Math.floor(state.stats.drones), MAX_DRONES);
    const orbit = balance.drones.orbitRadius;
    for (let i = 0; i < MAX_DRONES; i++) {
      const drone = this.drones[i];
      if (i >= drones) {
        if (drone.visible) drone.setVisible(false);
        continue;
      }
      const angle = state.elapsed * DRONE_SPIN + (i * Phaser.Math.TAU) / drones;
      drone
        .setPosition(cursorX + Math.cos(angle) * orbit, cursorY + Math.sin(angle) * orbit)
        .setVisible(true);
    }
  }

  private updateCracks(state: RunState): void {
    const slot = state.coreSlot;
    const core = slot >= 0 ? state.crystals[slot] : null;
    const stage = core?.active === true ? coreCrackStage(core.hp, core.maxHp) : 0;
    for (let i = 0; i < this.cracks.length; i++) {
      const crack = this.cracks[i];
      const show = i < stage;
      if (show !== crack.visible) crack.setVisible(show);
      if (show && core) {
        const body = this.bodies[slot];
        crack.setPosition(core.x, core.y).setRotation(body.rotation).setScale(body.scaleX);
      }
    }
  }

  private updateBolts(dt: number): void {
    for (let i = 0; i < BOLT_POOL; i++) {
      if (this.boltLeft[i] <= 0) continue;
      this.boltLeft[i] -= dt;
      if (this.boltLeft[i] <= 0) {
        this.bolts[i].setVisible(false);
        continue;
      }
      // Full brightness for the first half, then out.
      this.bolts[i].setAlpha(Math.min(1, (2 * this.boltLeft[i]) / this.boltLife[i]));
    }
  }

  private updateFlares(dt: number): void {
    for (let i = 0; i < FLARE_POOL; i++) {
      const flare = this.flares[i];
      if (!flare.visible) continue;
      this.flareAge[i] += dt;
      const t = this.flareAge[i] / this.flareLife[i];
      if (t >= 1) {
        flare.setVisible(false);
        continue;
      }
      const eased = 1 - (1 - t) * (1 - t);
      flare
        .setScale(this.flareScale[i] * (0.5 + 0.5 * eased))
        .setAlpha(this.flareAlpha[i] * (1 - t));
    }
  }

  private updateNumbers(dt: number): void {
    for (let i = 0; i < NUMBER_POOL; i++) {
      const life = this.numberLife[i];
      if (life <= 0) continue;
      this.numberAge[i] += dt;
      const t = this.numberAge[i] / life;
      const box = this.numberBoxes[i];
      if (t >= 1) {
        this.numberLife[i] = 0;
        box.setVisible(false);
        continue;
      }
      const eased = 1 - (1 - t) * (1 - t);
      // Pops in a little too large, settles, then fades over the last third.
      const pop = t < 0.2 ? 0.7 + 2.5 * t : Math.max(1, 1.2 - (t - 0.2) * 2);
      box
        .setPosition(
          this.numberX[i] + this.numberDrift[i] * t,
          this.numberY[i] - NUMBER_RISE * eased,
        )
        .setScale(pop)
        .setAlpha(t > 0.66 ? (1 - t) * 3 : 1);
    }
  }

  /** The follow-up blasts of the Core explosion, on the slowed view clock. */
  private updateBreak(dt: number): void {
    if (this.breakClock < 0) return;
    this.breakClock += dt;
    const total = balance.feel.coreBreakParticles * (this.lowQuality ? 0.5 : 1);
    while (
      this.nextAftershock < AFTERSHOCKS.length &&
      this.breakClock >= AFTERSHOCKS[this.nextAftershock]
    ) {
      // Spread round the Core, a different way each time.
      const angle = this.nextAftershock * 2.4 + 0.6;
      const x = this.breakX + Math.cos(angle) * this.breakRadius * 0.7;
      const y = this.breakY + Math.sin(angle) * this.breakRadius * 0.7;
      this.boom.setParticleTint(this.breakColor);
      this.boom.explode(Math.ceil((total * 0.25) / AFTERSHOCKS.length), x, y);
      this.flare(x, y, this.breakRadius * 1.6, 0.3, 0xffffff, 0.9);
      this.ring(x, y, this.breakRadius * 1.4, 0.3, this.breakColor, 4);
      this.nextAftershock++;
    }
    if (this.nextAftershock >= AFTERSHOCKS.length) this.breakClock = -1;
  }

  private updateCrystals(state: RunState, dt: number): void {
    const scaleIn = balance.spawn.scaleInSeconds;
    const squashSeconds = balance.feel.squashSeconds;
    const squashDepth = 1 - balance.feel.squashScale;
    const hue = Math.floor((this.clock / HUE_SECONDS) * HUE_STEPS) % HUE_STEPS;
    for (let slot = 0; slot < MAX_CRYSTALS; slot++) {
      const c = state.crystals[slot];
      const body = this.bodies[slot];
      if (!c.active) {
        if (body.visible) this.hideCrystal(slot);
        continue;
      }
      // Ease-out-back: overshoots a touch, then settles at full size.
      const t = Math.min(c.age / scaleIn, 1) - 1;
      const grow = 1 + 2.7 * t * t * t + 1.7 * t * t;

      if (this.flash[slot] > 0) {
        this.flash[slot] -= dt;
        if (this.flash[slot] <= 0) body.clearTint();
      }
      let squash = 1;
      if (this.squash[slot] > 0 && squashSeconds > 0) {
        this.squash[slot] = Math.max(0, this.squash[slot] - dt);
        // Down to the squash scale at the midpoint, then back to full size.
        squash = 1 - squashDepth * Math.sin((Math.PI * this.squash[slot]) / squashSeconds);
      }
      const bodyScale = grow * squash * SPRITE_SCALE;
      if (bodyScale !== this.bodyScale[slot]) {
        this.bodyScale[slot] = bodyScale;
        body.setScale(bodyScale);
      }
      // A crystal with a lifetime blinks through its last second.
      const lifetime = CRYSTAL_KINDS[c.kind].lifetime;
      const left = lifetime - c.age;
      body.setAlpha(lifetime > 0 && left < 1 && Math.floor(left * 8) % 2 === 0 ? 0.25 : 1);

      const def = CRYSTAL_KINDS[c.kind];
      const glow = this.glows[slot];
      // Each glow breathes on its own beat, so a field of crystals never pulses as one.
      const speed = def.blastRadius > 0 ? GLOW_BREATH_SPEED_HOT : GLOW_BREATH_SPEED;
      const glowScale = ((c.radius * GLOW_SPREAD) / GLOW_SIZE) * grow * SPRITE_SCALE;
      if (glowScale !== this.glowScale[slot]) {
        this.glowScale[slot] = glowScale;
        glow.setScale(glowScale);
      }
      glow.setAlpha(GLOW_ALPHA + GLOW_BREATH * Math.sin(this.clock * speed + c.id));
      if (def.shimmer) {
        // Each one starts somewhere else on the wheel. A white hit flash is left alone.
        const step = (hue + c.id * 17) % HUE_STEPS;
        glow.setTint(HUE_GLOW[step]);
        if (this.flash[slot] <= 0) body.setTint(HUE_BODY[step]);
      }
    }
  }

  private updatePieces(state: RunState, cursorX: number, cursorY: number): void {
    for (let i = 0; i < MAX_PIECES; i++) {
      const p = state.pieces[i];
      const sprite = this.pieces[i];
      if (!p.active) {
        if (sprite.visible) sprite.setVisible(false);
        continue;
      }
      sprite.setPosition(p.x, p.y);
      if (!sprite.visible) sprite.setVisible(true);
      if (p.speed > 0) {
        // Pulled by the magnet: the piece points at the cursor and stretches with its
        // speed, so it reads as a streak. The shard texture is drawn pointing up.
        const stretch = Math.min(STREAK_MAX, 1 + p.speed / STREAK_SPEED);
        sprite
          .setRotation(Math.atan2(cursorY - p.y, cursorX - p.x) + Math.PI / 2)
          .setScale(SPRITE_SCALE * (1 - 0.08 * stretch), SPRITE_SCALE * stretch);
        this.streaking[i] = 1;
      } else if (this.streaking[i] === 1) {
        this.streaking[i] = 0;
        sprite.setRotation(i * 0.7).setScale(SPRITE_SCALE);
      }
    }
  }

  private updateRings(dt: number): void {
    for (let i = 0; i < RING_POOL; i++) {
      const ring = this.rings[i];
      if (!ring.visible) continue;
      this.ringAge[i] += dt;
      const t = this.ringAge[i] / this.ringLife[i];
      if (t >= 1) {
        ring.setVisible(false);
        continue;
      }
      // Ease-out: fast at first, so the ring reads as a burst from the centre.
      const eased = 1 - (1 - t) * (1 - t);
      ring.setScale((this.ringRadius[i] * (0.2 + 0.8 * eased)) / RING_BASE_RADIUS).setAlpha(1 - t);
    }
  }

  private updateSweep(dt: number): void {
    this.sweepTime += dt;
    const t = this.sweepProgress;
    const eased = t * t;
    this.dim.setAlpha(0.45 * t);
    for (let i = 0; i < MAX_PIECES; i++) {
      const sprite = this.pieces[i];
      if (!sprite.visible) continue;
      if (t >= 1) {
        sprite.setVisible(false);
        continue;
      }
      sprite.setPosition(
        this.sweepFromX[i] + (this.sweepTargetX - this.sweepFromX[i]) * eased,
        this.sweepFromY[i] + (this.sweepTargetY - this.sweepFromY[i]) * eased,
      );
    }
  }
}
