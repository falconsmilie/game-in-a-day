import Phaser from 'phaser';
import { playSound, resumeAudio, toggleMuted } from '../audio/sfx';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS } from '../rules/crystals';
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
import { fitScene, renderScale } from '../view/display';
import { FieldView } from '../view/fieldView';
import { Hud } from '../view/hud';
import { palette } from '../view/palette';

/** Largest step handed to the rules; a slow frame slows the game instead of skipping it. */
const MAX_DT = 1 / 30;
/** Shortest pause between time-up and the Results overlay, even with nothing to sweep. */
const MIN_END_SECONDS = 0.35;
/** How long the Core explosion plays before the Win screen (SPEC section 6). */
const CORE_BREAK_SECONDS = 1.5;
const CORE_BREAK_SHAKE = 14;
/** Chain Lightning arcs and drone shots stay on screen this long (SPEC section 8). */
const BOLT_SECONDS = 0.08;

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

  constructor() {
    super('Run');
  }

  create(): void {
    session.runsStarted++;
    const seed = session.seedOverride ?? (Date.now() ^ (session.runsStarted * 0x9e3779b1)) >>> 0;
    this.state = createRun(seed, deriveStats(game.levels));
    this.endClock = 0;
    this.resultsShown = false;
    this.summary = null;

    // Two cameras, so screen shake moves the field and leaves the HUD readable.
    const world = this.add.layer();
    const hudLayer = this.add.layer();
    this.field = new FieldView(this, world);
    this.hud = new Hud(this, hudLayer);
    this.cameras.main.ignore(hudLayer);
    // A camera is sized in canvas pixels, which is what this.scale holds.
    this.cameras.add(0, 0, this.scale.width, this.scale.height).ignore(world);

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
    const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
    this.input.keyboard?.on(`${keyDown}M`, this.onMuteKey, this);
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

  /** Re-reads the balance table and the upgrade levels into the live run. */
  refreshStats(): void {
    Object.assign(this.state.stats, deriveStats(game.levels));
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

  private onMuteKey(event: KeyboardEvent): void {
    if (!event.repeat) toggleMuted();
  }

  private onPauseKey(event: KeyboardEvent): void {
    if (!event.repeat) this.pauseRun();
  }

  override update(_time: number, deltaMs: number): void {
    const state = this.state;
    const frame = Math.min(deltaMs / 1000, MAX_DT);
    game.stats.playSeconds += frame;

    // The pause overlay can change these while this scene is paused.
    if (game.settings.muted !== this.shownMuted) {
      this.shownMuted = game.settings.muted;
      this.hud.setMuted(this.shownMuted);
    }
    this.field.lowQuality = game.settings.quality === 'low';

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

    if (state.ended && !this.summary) {
      // Bank and save at once, so closing the tab on the Results screen loses nothing.
      this.summary = bankRun(game, state);
      saveGame();
    }

    this.field.update(state, frame, this.pointerInput.x, this.pointerInput.y);

    // During the sweep the counter climbs as the pieces arrive.
    const pending = state.ended ? state.sweptShards * (1 - this.field.sweepProgress) : 0;
    this.hud.update(state, state.shards - pending, frame);

    if (this.summary && !this.resultsShown) {
      this.endClock += frame;
      if (this.summary.coreBroken) {
        // A win skips Results: the explosion plays out, then the Win screen takes over.
        if (this.endClock >= CORE_BREAK_SECONDS) {
          this.resultsShown = true;
          this.scene.start('Win');
        }
      } else if (this.field.sweepProgress >= 1 && this.endClock >= MIN_END_SECONDS) {
        this.resultsShown = true;
        this.scene.launch('Results', this.summary);
      }
    }
  }

  /** Turns the events of one rule step into sprites, rings, particles, shake and sound. */
  private present(events: RunEvents): void {
    const feel = balance.feel;
    const low = this.field.lowQuality;
    let shakePx = 0;
    for (let i = 0; i < events.count; i++) {
      const e = events.items[i];
      switch (e.type) {
        case EventType.Spawn:
          this.field.showCrystal(e.slot, e.kind, this.state.crystals[e.slot].id, e.x, e.y);
          break;
        case EventType.Pulse:
          // A giant pulse (crit set) draws a heavier ring at its larger radius.
          this.field.ring(e.x, e.y, e.value, feel.pulseRingSeconds, palette.accent, e.crit ? 6 : 3);
          // One click per pulse that connects, not one per crystal.
          if (e.count > 0) playSound('hit');
          break;
        case EventType.Hit:
          this.field.hitCrystal(e.slot);
          break;
        case EventType.Arc:
          this.field.bolt(
            this.pointerInput.x,
            this.pointerInput.y,
            e.x,
            e.y,
            palette.accent,
            BOLT_SECONDS,
          );
          break;
        case EventType.DroneHit:
          this.field.droneShot(e.count, e.x, e.y, BOLT_SECONDS);
          break;
        case EventType.Shatter:
          this.field.hideCrystal(e.slot);
          this.field.burst(e.x, e.y, CRYSTAL_KINDS[e.kind].color);
          shakePx = Math.max(shakePx, feel.shatterShake);
          playSound('shatter');
          break;
        case EventType.Blast:
          this.field.ring(e.x, e.y, e.value, feel.blastRingSeconds, palette.blast, 5);
          shakePx = Math.max(shakePx, feel.blastShake);
          break;
        case EventType.Shock:
          // A thin ring per shatter gets busy on a full field, so Low quality skips it.
          if (!low) this.field.ring(e.x, e.y, e.value, feel.pulseRingSeconds, palette.uiText, 1.5);
          break;
        case EventType.Expire:
          this.field.hideCrystal(e.slot);
          break;
        case EventType.Overtime:
          this.hud.showOvertime();
          break;
        case EventType.CoreBreak:
          this.field.hideCrystal(e.slot);
          this.field.coreBreak(e.x, e.y, CRYSTAL_KINDS[e.kind].color);
          this.cameras.main.flash(500, 255, 255, 255);
          shakePx = Math.max(shakePx, CORE_BREAK_SHAKE);
          playSound('shatter');
          break;
        case EventType.Collect:
          this.hud.popShards();
          playSound('collect');
          break;
        case EventType.TimeUp:
          this.field.beginSweep(this.hud.counterX, this.hud.counterY);
          break;
        default:
          break;
      }
    }
    if (shakePx > 0 && game.settings.shake) {
      // Camera shake takes a fraction of the view per axis; this makes it whole pixels.
      this.shake.set(shakePx / balance.field.width, shakePx / balance.field.height);
      this.cameras.main.shake(feel.shakeSeconds * 1000, this.shake, true);
    }
  }
}
