import Phaser from 'phaser';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS } from '../rules/crystals';
import { MAX_CRYSTALS, MAX_PIECES, type RunState } from '../rules/run';
import { palette } from './palette';
import {
  CORE_CRACKS,
  CRYSTAL_VARIANTS,
  crystalTexture,
  GLOW_SIZE,
  SPRITE_SCALE,
  TEX,
} from './textures';

const RING_POOL = 16;
/** Lines for Chain Lightning arcs and drone shots. */
const BOLT_POOL = 12;
const MAX_DRONES = 8;
/** Radians per second the drones circle the cursor at. */
const DRONE_SPIN = 2.4;
/** The Core shows one more crack below each of these shares of its HP. */
const CRACK_BELOW = [0.75, 0.5, 0.25];
const CORE_BREAK_PARTICLES = 200;
/** Particles of the Core explosion play slowed, as the stand-in for slow motion. */
const CORE_BREAK_TIME_SCALE = 0.35;
/** Rings are drawn once at this radius and scaled, so no geometry is rebuilt per frame. */
const RING_BASE_RADIUS = 100;
const GLOW_SPREAD = 3.4;
const SWEEP_SECONDS = 0.45;
/** A hit crystal dips to SQUASH_SCALE and back over this long. */
const SQUASH_SECONDS = 0.1;
const SQUASH_SCALE = 0.9;
/** Hard cap on live particles (SPEC section 13). */
const MAX_PARTICLES = 600;

const DEPTH = {
  glow: 0,
  crystal: 1,
  crack: 1.5,
  piece: 2,
  spark: 3,
  ring: 4,
  bolt: 4,
  cursor: 5,
  dim: 6,
  sweep: 7,
};

/**
 * Draws the playfield from the run state. Every object is created once here and reused:
 * sprite `i` always shows crystal slot `i` or piece slot `i`.
 */
export class FieldView {
  private readonly glows: Phaser.GameObjects.Image[] = [];
  private readonly bodies: Phaser.GameObjects.Image[] = [];
  private readonly pieces: Phaser.GameObjects.Image[] = [];
  /** Seconds of white flash and of squash left, per crystal slot. */
  private readonly flash = new Float32Array(MAX_CRYSTALS);
  private readonly squash = new Float32Array(MAX_CRYSTALS);
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;

  private readonly rings: Phaser.GameObjects.Arc[] = [];
  private readonly ringAge = new Float32Array(RING_POOL);
  private readonly ringLife = new Float32Array(RING_POOL);
  private readonly ringRadius = new Float32Array(RING_POOL);

  private readonly bolts: Phaser.GameObjects.Line[] = [];
  /** Seconds each bolt stays visible. */
  private readonly boltLeft = new Float32Array(BOLT_POOL);
  private nextBolt = 0;

  private readonly drones: Phaser.GameObjects.Arc[] = [];
  private readonly cracks: Phaser.GameObjects.Image[] = [];

  /** Low quality halves particle counts (SPEC section 13). The Run scene sets this. */
  lowQuality = false;

  private readonly cursorRing: Phaser.GameObjects.Arc;
  private readonly cursorDot: Phaser.GameObjects.Arc;
  private readonly dim: Phaser.GameObjects.Rectangle;

  /** Pulse radius the cursor ring was last styled for. */
  private cursorRadius = -1;

  private sweeping = false;
  private sweepTime = 0;
  private sweepTargetX = 0;
  private sweepTargetY = 0;
  private readonly sweepFromX = new Float32Array(MAX_PIECES);
  private readonly sweepFromY = new Float32Array(MAX_PIECES);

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
          .line(0, 0, 0, 0, 0, 0, palette.accent, 1)
          .setOrigin(0)
          .setLineWidth(2)
          .setDepth(DEPTH.bolt)
          .setVisible(false),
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
        maxAliveParticles: MAX_PARTICLES,
      })
      .setDepth(DEPTH.spark);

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
    layer.add(this.drones);
    layer.add(this.cracks);
    layer.add([this.sparks, this.cursorRing, this.cursorDot, this.dim]);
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
    this.squash[slot] = SQUASH_SECONDS;
  }

  /** A burst of particles in a crystal's colour. */
  burst(x: number, y: number, color: number): void {
    const feel = balance.feel;
    this.sparks.setParticleTint(color);
    const count = Phaser.Math.Between(feel.shatterParticlesMin, feel.shatterParticlesMax);
    this.sparks.explode(this.lowQuality ? Math.ceil(count / 2) : count, x, y);
  }

  /** The Core broke: its cracks go and a large, slowed burst takes its place. */
  coreBreak(x: number, y: number, color: number): void {
    for (const crack of this.cracks) crack.setVisible(false);
    this.sparks.setParticleTint(color);
    this.sparks.timeScale = CORE_BREAK_TIME_SCALE;
    this.sparks.explode(this.lowQuality ? CORE_BREAK_PARTICLES / 2 : CORE_BREAK_PARTICLES, x, y);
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

  /** A straight line that shows for `seconds`: a Chain Lightning arc or a drone shot. */
  bolt(x1: number, y1: number, x2: number, y2: number, color: number, seconds: number): void {
    const i = this.nextBolt;
    this.nextBolt = (i + 1) % BOLT_POOL;
    this.boltLeft[i] = seconds;
    this.bolts[i].setTo(x1, y1, x2, y2).setStrokeStyle(2, color, 1).setVisible(true);
  }

  /** A shot from drone `index`, wherever it is on its circle right now, to a crystal. */
  droneShot(index: number, x: number, y: number, seconds: number): void {
    const drone = this.drones[index % MAX_DRONES];
    this.bolt(drone.x, drone.y, x, y, 0xffffff, seconds);
  }

  /** Time-up: loose pieces fly to the shard counter and the field dims. */
  beginSweep(targetX: number, targetY: number): void {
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
    this.cursorRing.setVisible(false);
    this.cursorDot.setVisible(false);
    for (let i = 0; i < MAX_DRONES; i++) this.drones[i].setVisible(false);
    this.dim.setVisible(true);
  }

  /** 0 to 1 through the time-up sweep; 0 before it starts. */
  get sweepProgress(): number {
    return this.sweeping ? Math.min(this.sweepTime / SWEEP_SECONDS, 1) : 0;
  }

  update(state: RunState, dt: number, cursorX: number, cursorY: number): void {
    this.updateRings(dt);
    this.updateBolts(dt);
    if (this.sweeping) {
      this.updateSweep(dt);
      return;
    }
    this.updateCrystals(state, dt);
    this.updateCracks(state);
    this.updatePieces(state);
    const radius = state.stats.pulseRadius;
    if (radius !== this.cursorRadius) {
      // The stroke scales with the ring, so restyle it to stay 2 px at any radius.
      this.cursorRadius = radius;
      this.cursorRing
        .setScale(radius / RING_BASE_RADIUS)
        .setStrokeStyle((2 * RING_BASE_RADIUS) / radius, palette.accent, 0.35);
    }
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
    for (let i = 0; i < this.cracks.length; i++) {
      const crack = this.cracks[i];
      const show = core?.active === true && core.hp <= core.maxHp * CRACK_BELOW[i];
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
      if (this.boltLeft[i] <= 0) this.bolts[i].setVisible(false);
    }
  }

  private updateCrystals(state: RunState, dt: number): void {
    const scaleIn = balance.spawn.scaleInSeconds;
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
      if (this.squash[slot] > 0) {
        this.squash[slot] = Math.max(0, this.squash[slot] - dt);
        // Down to SQUASH_SCALE at the midpoint, then back to full size.
        squash = 1 - (1 - SQUASH_SCALE) * Math.sin((Math.PI * this.squash[slot]) / SQUASH_SECONDS);
      }
      body.setScale(grow * squash * SPRITE_SCALE);
      // A crystal with a lifetime blinks through its last second.
      const lifetime = CRYSTAL_KINDS[c.kind].lifetime;
      const left = lifetime - c.age;
      body.setAlpha(lifetime > 0 && left < 1 && Math.floor(left * 8) % 2 === 0 ? 0.25 : 1);
      this.glows[slot].setScale(((c.radius * GLOW_SPREAD) / GLOW_SIZE) * grow * SPRITE_SCALE);
    }
  }

  private updatePieces(state: RunState): void {
    for (let i = 0; i < MAX_PIECES; i++) {
      const p = state.pieces[i];
      const sprite = this.pieces[i];
      if (!p.active) {
        if (sprite.visible) sprite.setVisible(false);
        continue;
      }
      sprite.setPosition(p.x, p.y);
      if (!sprite.visible) sprite.setVisible(true);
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
