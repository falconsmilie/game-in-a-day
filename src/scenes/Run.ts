import Phaser from 'phaser';
import { chimeRate, shatterRate } from '../audio/pitch';
import { playSound, resumeAudio, toggleMuted } from '../audio/sfx';
import { holdWorstCase, worstCaseLevels } from '../debug/worstCase';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS, kindIndex } from '../rules/crystals';
import { bankRun, type RunSummary } from '../rules/game';
import {
  createRun,
  EventType,
  expireTimer,
  type RunEvents,
  type RunInput,
  type RunState,
  step,
} from '../rules/run';
import { deriveStats } from '../rules/stats';
import { session } from '../session';
import { game, saveGame } from '../store';
import { createFrameWatch, resetFrameWatch, watchFrame } from '../view/autoQuality';
import { fitScene, renderScale, updateRenderScale } from '../view/display';
import { showsDamageNumber } from '../view/feedback';
import { coreCrackStage, FieldView } from '../view/fieldView';
import { Hud } from '../view/hud';
import { palette } from '../view/palette';
import { addBackdrop, bindMuteKey } from '../view/ui';

/** Largest step handed to the rules; a slow frame slows the game instead of skipping it. */
const MAX_DT = 1 / 30;
/** Shortest pause between time-up and the Results overlay, even with nothing to sweep. */
const MIN_END_SECONDS = 0.35;
/** The backdrop is drawn this far past each edge, so a shake never shows a bare border. */
const BACKDROP_OVERSCAN = 24;
/** The slow motion of the Core explosion eases back to full speed over this last share of it. */
const CORE_BREAK_EASE = 0.4;
const AUTO_LOW_NOTICE = 'Quality set to Low to keep the game smooth. Press Esc to change it back.';
const GILDED = kindIndex('gilded');
const CORE = kindIndex('core');

/** The arcade loop. Steps the rules, then turns their events into pictures. */
export class RunScene extends Phaser.Scene {
  // These are assigned in create(), which Phaser always runs before update().
  private state!: RunState;
  private field!: FieldView;
  private hud!: Hud;

  private readonly pointerInput: RunInput = { x: 0, y: 0 };
  private readonly shake = new Phaser.Math.Vector2();
  private pointerSeen = false;
  private endClock = 0;
  private resultsShown = false;
  /** Set once the finished run has been added to the bank. */
  private summary: RunSummary | null = null;
  private shownMuted = false;
  /** Cracks the Core shows so far this run, to tell when it gains one. */
  private coreStage = 0;
  /** Screen shakes started this run, for the debug hook. */
  private shakes = 0;
  /** The bloom filters on the playfield camera, or null without WebGL. */
  private bloom: Phaser.Types.Actions.AddEffectBloomReturn | null = null;
  /** Frame times of this run, for the automatic switch to Low quality. */
  private readonly frameWatch = createFrameWatch();
  /** True for the debug hook's worst-case scene, which is never banked or saved. */
  private worstCase = false;

  constructor() {
    super('Run');
  }

  create(): void {
    session.runsStarted++;
    const seed = session.seedOverride ?? (Date.now() ^ (session.runsStarted * 0x9e3779b1)) >>> 0;
    this.worstCase = session.worstCase;
    this.state = createRun(seed, deriveStats(this.worstCase ? worstCaseLevels() : game.levels));
    resetFrameWatch(this.frameWatch);
    this.endClock = 0;
    this.resultsShown = false;
    this.summary = null;
    this.coreStage = 0;
    this.shakes = 0;

    // Two cameras, so screen shake moves the field and leaves the HUD readable.
    const world = this.add.layer();
    const hudLayer = this.add.layer();
    world.add(addBackdrop(this, BACKDROP_OVERSCAN));
    this.field = new FieldView(this, world);
    this.hud = new Hud(this, hudLayer, {
      onMute: () => {
        toggleMuted();
      },
      onPause: () => this.pauseRun(),
    });
    this.cameras.main.ignore(hudLayer);
    // A camera is sized in canvas pixels, which is what this.scale holds.
    this.cameras.add(0, 0, this.scale.width, this.scale.height).ignore(world);

    // Bloom is a filter, and filters need WebGL: on the Canvas fallback there is none.
    // It is on the playfield camera only, so the HUD numbers stay crisp.
    this.bloom = null;
    if (this.renderer.type === Phaser.WEBGL) {
      // One blur step at the highest quality: many samples close together give a smooth
      // glow in a single step. Every further step is two more passes over the whole
      // canvas, and at the largest render scale that canvas is 2560x1440.
      this.bloom = Phaser.Actions.AddEffectBloom(this.cameras.main, {
        blurQuality: 2,
        blurSteps: 1,
      })[0];
    }
    this.applyBloom();

    this.field.showAll(this.state);

    // Start under the real pointer if it has been used, else where the rules put it.
    const pointer = this.input.activePointer;
    this.pointerSeen = pointer.x !== 0 || pointer.y !== 0;
    // Pointer positions are in canvas pixels; the rules work in game pixels.
    this.pointerInput.x = this.pointerSeen ? pointer.x / renderScale() : this.state.cursorX;
    this.pointerInput.y = this.pointerSeen ? pointer.y / renderScale() : this.state.cursorY;
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointer, this);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.input.setDefaultCursor('crosshair');

    this.shownMuted = game.settings.muted;
    this.hud.setMuted(this.shownMuted);
    // update() sees the setting change and redraws the mute button.
    bindMuteKey(this);
    const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
    this.input.keyboard?.on(`${keyDown}ESC`, this.onPauseKey, this);

    // The game emitter outlives this scene, so these come off again on shutdown.
    const gameEvents = this.game.events;
    gameEvents.on(Phaser.Core.Events.BLUR, this.pauseRun, this);
    gameEvents.on(Phaser.Core.Events.HIDDEN, this.pauseRun, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      gameEvents.off(Phaser.Core.Events.BLUR, this.pauseRun, this);
      gameEvents.off(Phaser.Core.Events.HIDDEN, this.pauseRun, this);
    });
    fitScene(this);
  }

  /** The live run, for the debug hook. */
  getRunState(): RunState {
    return this.state;
  }

  /** What is on screen right now that the rules do not know about, for the debug hook. */
  getViewCounts(): {
    particles: number;
    damageNumbers: number;
    shakes: number;
    notice: string;
  } {
    return {
      particles: this.field.particleCount,
      damageNumbers: this.field.numberCount,
      shakes: this.shakes,
      notice: this.hud.noticeText,
    };
  }

  /** True while the bloom pass is drawing: WebGL and High quality. */
  isBloomOn(): boolean {
    return this.bloom?.parallelFilters.active === true;
  }

  /**
   * Sets the bloom from the Quality setting and the feel values. Called every frame: the
   * pause overlay, a window resize and the tuning panel can each change what it should be.
   */
  private applyBloom(): void {
    const bloom = this.bloom;
    if (!bloom) return;
    const on = game.settings.quality !== 'low';
    if (bloom.parallelFilters.active !== on) bloom.parallelFilters.active = on;
    if (!on) return;
    const feel = balance.feel;
    // The blur is measured in canvas pixels, so it grows with the render scale and the
    // glow covers the same part of the picture at any window size.
    const radius = feel.bloomBlur * renderScale();
    if (bloom.blur.x !== radius) {
      bloom.blur.x = radius;
      bloom.blur.y = radius;
    }
    if (bloom.threshold.edge1[0] !== feel.bloomThreshold) {
      bloom.threshold.setEdge(feel.bloomThreshold, 1);
    }
    bloom.parallelFilters.blend.amount = feel.bloomStrength;
  }

  /** Re-reads the balance table and the upgrade levels into the live run. */
  refreshStats(): void {
    const levels = this.worstCase ? worstCaseLevels() : game.levels;
    Object.assign(this.state.stats, deriveStats(levels));
  }

  /**
   * The automatic switch to Low quality (SPEC section 13): once per visit, when the frame
   * rate has stayed too low, and never against a player who is already on Low.
   */
  private watchFrameRate(): void {
    if (!session.autoQuality || session.autoLowDone || game.settings.quality === 'low') return;
    // The loop's own delta is smoothed and capped; the raw one is what the player sees.
    if (!watchFrame(this.frameWatch, this.game.loop.rawDelta / 1000)) return;
    session.autoLowDone = true;
    game.settings.quality = 'low';
    saveGame();
    // Low is drawn at 1280x720, so the canvas may change size here.
    updateRenderScale(this.game);
    this.hud.showNotice(AUTO_LOW_NOTICE);
  }

  /** Ends the run on the next frame, as if the timer had run out. */
  endRun(): void {
    expireTimer(this.state);
  }

  /** Opens the pause overlay. Does nothing once the run is over or already paused. */
  pauseRun(): void {
    if (this.state.ended || !this.scene.isActive() || this.scene.isActive('Pause')) return;
    this.scene.pause();
    this.scene.launch('Pause', { from: 'Run' });
  }

  private onPointer(): void {
    this.pointerSeen = true;
  }

  private onPointerDown(): void {
    this.pointerSeen = true;
    resumeAudio();
  }

  private onPauseKey(event: KeyboardEvent): void {
    if (!event.repeat) this.pauseRun();
  }

  override update(_time: number, deltaMs: number): void {
    const state = this.state;
    const frame = Math.min(deltaMs / 1000, MAX_DT);
    if (!this.worstCase) game.stats.playSeconds += frame;
    if (!state.ended) this.watchFrameRate();

    // The pause overlay can change these while this scene is paused.
    if (game.settings.muted !== this.shownMuted) {
      this.shownMuted = game.settings.muted;
      this.hud.setMuted(this.shownMuted);
    }
    this.field.lowQuality = game.settings.quality === 'low';
    this.applyBloom();

    if (this.pointerSeen) {
      const toGame = 1 / renderScale();
      this.pointerInput.x = this.input.activePointer.x * toGame;
      this.pointerInput.y = this.input.activePointer.y * toGame;
    }

    // A time scale above 1 takes several rule steps, each still at most MAX_DT.
    let remaining = frame * session.timeScale;
    while (remaining > 1e-9 && !state.ended) {
      const dt = Math.min(remaining, MAX_DT);
      remaining -= dt;
      this.present(step(state, dt, this.pointerInput));
    }
    // The worst-case scene is topped up after the rules have run, so the full load is what
    // gets drawn. It also holds the timer up: that run never ends or reaches the bank.
    if (this.worstCase) holdWorstCase(state, this.field);

    if (state.ended && !this.summary) {
      // Bank and save at once, so closing the tab on the Results screen loses nothing.
      this.summary = bankRun(game, state);
      saveGame();
    }

    // After the Core breaks, the field plays on in slow motion (SPEC section 6). The run
    // itself is over, so this only slows what is drawn.
    const viewScale = this.summary?.coreBroken ? this.coreBreakScale() : 1;
    this.field.setTimeScale(viewScale);
    this.field.update(state, frame * viewScale, this.pointerInput.x, this.pointerInput.y);

    // During the sweep the counter climbs as the pieces arrive.
    const pending = state.ended ? state.sweptShards * (1 - this.field.sweepProgress) : 0;
    this.hud.update(state, state.shards - pending, frame);

    if (this.summary && !this.resultsShown) {
      this.endClock += frame;
      if (this.summary.coreBroken) {
        // A win skips Results: the explosion plays out, then the Win screen takes over.
        if (this.endClock >= balance.feel.coreBreakSeconds) {
          this.resultsShown = true;
          this.scene.start('Win');
        }
      } else if (this.field.sweepProgress >= 1 && this.endClock >= MIN_END_SECONDS) {
        this.resultsShown = true;
        this.scene.launch('Results', this.summary);
      }
    }
  }

  /** How fast the view plays during the Core explosion: slow, then easing back to 1. */
  private coreBreakScale(): number {
    const feel = balance.feel;
    const easeFrom = feel.coreBreakSeconds * (1 - CORE_BREAK_EASE);
    if (this.endClock <= easeFrom) return feel.coreBreakSlowScale;
    const t = Math.min((this.endClock - easeFrom) / (feel.coreBreakSeconds - easeFrom), 1);
    return feel.coreBreakSlowScale + (1 - feel.coreBreakSlowScale) * t;
  }

  /**
   * Shakes the playfield by `pixels`, unless the player has turned screen shake off. Every
   * shake in the game goes through here, so the setting covers all of them.
   */
  private shakeField(pixels: number): void {
    if (pixels <= 0 || !game.settings.shake) return;
    this.shakes++;
    // Camera shake takes a fraction of the view per axis; this makes it whole pixels.
    this.shake.set(pixels / balance.field.width, pixels / balance.field.height);
    this.cameras.main.shake(balance.feel.shakeSeconds * 1000, this.shake, true);
  }

  /**
   * Turns the events of one rule step into sprites, rings, particles, shake and sound: one
   * case per row of the feel list (SPEC section 8).
   */
  private present(events: RunEvents): void {
    const feel = balance.feel;
    const state = this.state;
    const field = this.field;
    const low = field.lowQuality;
    const cursorX = this.pointerInput.x;
    const cursorY = this.pointerInput.y;
    let shakePx = 0;
    // A step can hold many events of one kind. Each sound plays once per step at most, so
    // these collect what happened and the sounds follow the loop.
    let pulseHit = false;
    let pulseMissed = false;
    let crit = false;
    let coreHit = false;
    let arced = false;
    let blasted = false;
    let collected = false;
    let shatterCombo = 0;
    let milestone = 0;

    for (let i = 0; i < events.count; i++) {
      const e = events.items[i];
      switch (e.type) {
        case EventType.Spawn:
          field.showCrystal(e.slot, e.kind, state.crystals[e.slot].id, e.x, e.y);
          if (e.kind === GILDED) {
            field.sparkle(e.x, e.y, CRYSTAL_KINDS[e.kind].color);
            playSound('ping');
          }
          break;
        case EventType.Pulse:
          // A giant pulse (crit set) draws a heavier ring at its larger radius.
          field.ring(e.x, e.y, e.value, feel.pulseRingSeconds, palette.accent, e.crit ? 6 : 3);
          if (e.count > 0) pulseHit = true;
          else pulseMissed = true;
          break;
        case EventType.Hit: {
          field.hitCrystal(e.slot);
          const def = CRYSTAL_KINDS[e.kind];
          if (e.crit) crit = true;
          if (showsDamageNumber(e.value, def.hp, e.crit)) {
            field.damageNumber(e.x, e.y - def.radius * 0.6, e.value, e.crit);
          }
          if (e.kind === CORE) {
            coreHit = true;
            const stage = coreCrackStage(state.crystals[e.slot].hp, def.hp);
            if (stage > this.coreStage && !state.coreBroken) {
              this.coreStage = stage;
              field.coreCrack(e.x, e.y, def.color, def.radius);
              shakePx = Math.max(shakePx, feel.blastShake);
            }
          }
          break;
        }
        case EventType.Arc:
          field.arc(cursorX, cursorY, e.x, e.y, palette.accent, feel.boltSeconds);
          arced = true;
          break;
        case EventType.DroneHit:
          field.droneShot(e.count, e.x, e.y, feel.boltSeconds);
          break;
        case EventType.Shatter:
          field.shatter(e.slot, e.kind, e.x, e.y);
          shakePx = Math.max(shakePx, feel.shatterShake);
          shatterCombo = Math.max(shatterCombo, e.count);
          break;
        case EventType.Blast:
          field.ring(e.x, e.y, e.value, feel.blastRingSeconds, palette.blast, 5);
          field.flare(e.x, e.y, e.value, feel.blastRingSeconds, palette.blast, 0.6);
          shakePx = Math.max(shakePx, feel.blastShake);
          blasted = true;
          break;
        case EventType.Shock:
          // A thin ring per shatter gets busy on a full field, so Low quality skips it.
          if (!low) field.ring(e.x, e.y, e.value, feel.shockRingSeconds, palette.uiText, 1.5);
          break;
        case EventType.Expire:
          field.hideCrystal(e.slot);
          break;
        case EventType.Overtime:
          this.hud.showOvertime();
          break;
        case EventType.ComboMilestone:
          this.hud.comboMilestone();
          milestone = Math.max(milestone, e.count);
          break;
        case EventType.TimeWarning:
          // The red, pulsing timer bar is drawn by the HUD from the time left.
          playSound('warn');
          break;
        case EventType.CoreBreak: {
          const def = CRYSTAL_KINDS[e.kind];
          field.hideCrystal(e.slot);
          field.coreBreak(e.x, e.y, def.color, def.radius);
          // Every camera flashes, so the HUD strip goes white with the field.
          for (const camera of this.cameras.cameras) camera.flash(600, 255, 255, 255);
          shakePx = Math.max(shakePx, feel.coreBreakShake);
          playSound('coreBreak');
          break;
        }
        case EventType.Collect:
          this.hud.popShards();
          collected = true;
          break;
        case EventType.TimeUp:
          field.beginSweep(this.hud.counterX, this.hud.counterY, !state.coreBroken);
          // A Core break has its own, longer sound.
          if (!state.coreBroken) playSound('timeup');
          break;
        default:
          break;
      }
    }

    // One click per pulse that connects, not one per crystal; a crit makes it the higher
    // click. A pulse that hits nothing gets the soft tick instead.
    if (crit) playSound('crit');
    else if (pulseHit) playSound('hit');
    else if (pulseMissed) playSound('tick');
    if (coreHit) playSound('knock');
    if (arced) playSound('zap');
    if (blasted) playSound('blast');
    if (shatterCombo > 0) playSound('shatter', shatterRate(shatterCombo));
    if (milestone > 0) playSound('chime', chimeRate(milestone));
    if (collected) {
      field.flare(cursorX, cursorY, 34, 0.14, palette.shards, 0.5);
      playSound('collect');
    }
    this.shakeField(shakePx);
  }
}
