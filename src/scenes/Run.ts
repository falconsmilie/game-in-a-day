import Phaser from 'phaser';
import { playSound, resumeAudio, toggleMuted } from '../audio/sfx';
import { balance } from '../rules/balance';
import { CRYSTAL_KINDS } from '../rules/crystals';
import {
  createRun,
  EventType,
  expireTimer,
  type RunEvents,
  type RunInput,
  type RunState,
  step,
} from '../rules/run';
import { baseStats } from '../rules/stats';
import { session } from '../session';
import { game } from '../store';
import { FieldView } from '../view/fieldView';
import { Hud } from '../view/hud';
import { palette } from '../view/palette';

/** Largest step handed to the rules; a slow frame slows the game instead of skipping it. */
const MAX_DT = 1 / 30;
/** Shortest pause between time-up and the Results overlay, even with nothing to sweep. */
const MIN_END_SECONDS = 0.35;

/** The 45-second arcade loop. Steps the rules, then turns their events into pictures. */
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

  constructor() {
    super('Run');
  }

  create(): void {
    session.runsStarted++;
    const seed = session.seedOverride ?? (Date.now() ^ (session.runsStarted * 0x9e3779b1)) >>> 0;
    this.state = createRun(seed);
    this.endClock = 0;
    this.resultsShown = false;

    // Two cameras, so screen shake moves the field and leaves the HUD readable.
    const world = this.add.layer();
    const hudLayer = this.add.layer();
    this.field = new FieldView(this, world);
    this.hud = new Hud(this, hudLayer);
    this.cameras.main.ignore(hudLayer);
    this.cameras.add(0, 0, this.scale.width, this.scale.height).ignore(world);

    this.field.showAll(this.state);

    // Start under the real pointer if it has been used, else where the rules put it.
    const pointer = this.input.activePointer;
    this.pointerSeen = pointer.x !== 0 || pointer.y !== 0;
    this.pointerInput.x = this.pointerSeen ? pointer.x : this.state.cursorX;
    this.pointerInput.y = this.pointerSeen ? pointer.y : this.state.cursorY;
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointer, this);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.input.setDefaultCursor('crosshair');

    this.hud.setMuted(game.settings.muted);
    const keyDown = Phaser.Input.Keyboard.Events.KEY_DOWN;
    this.input.keyboard?.on(`${keyDown}M`, this.onMuteKey, this);
  }

  /** The live run, for the debug hook. */
  getRunState(): RunState {
    return this.state;
  }

  /** Re-reads the balance table into the live run, after the tuning panel changes it. */
  refreshStats(): void {
    Object.assign(this.state.stats, baseStats());
  }

  /** Ends the run on the next frame, as if the timer had run out. */
  endRun(): void {
    expireTimer(this.state);
  }

  private onPointer(): void {
    this.pointerSeen = true;
  }

  private onPointerDown(): void {
    this.pointerSeen = true;
    resumeAudio();
  }

  private onMuteKey(event: KeyboardEvent): void {
    if (!event.repeat) this.hud.setMuted(toggleMuted());
  }

  override update(_time: number, deltaMs: number): void {
    const state = this.state;
    const frame = Math.min(deltaMs / 1000, MAX_DT);

    if (this.pointerSeen) {
      this.pointerInput.x = this.input.activePointer.x;
      this.pointerInput.y = this.input.activePointer.y;
    }

    // A time scale above 1 takes several rule steps, each still at most MAX_DT.
    let remaining = frame * session.timeScale;
    while (remaining > 1e-9 && !state.ended) {
      const dt = Math.min(remaining, MAX_DT);
      remaining -= dt;
      this.present(step(state, dt, this.pointerInput));
    }

    this.field.update(state, frame, this.pointerInput.x, this.pointerInput.y);

    // During the sweep the counter climbs as the pieces arrive.
    const pending = state.ended ? state.sweptShards * (1 - this.field.sweepProgress) : 0;
    this.hud.update(state, state.shards - pending, frame);

    if (state.ended && !this.resultsShown) {
      this.endClock += frame;
      if (this.field.sweepProgress >= 1 && this.endClock >= MIN_END_SECONDS) {
        this.resultsShown = true;
        this.scene.launch('Results', {
          shards: Math.floor(state.shards),
          shattered: state.shattered,
          bestCombo: state.bestCombo,
        });
      }
    }
  }

  /** Turns the events of one rule step into sprites, rings, particles, shake and sound. */
  private present(events: RunEvents): void {
    const feel = balance.feel;
    let shakePx = 0;
    for (let i = 0; i < events.count; i++) {
      const e = events.items[i];
      switch (e.type) {
        case EventType.Spawn:
          this.field.showCrystal(e.slot, e.kind, this.state.crystals[e.slot].id, e.x, e.y);
          break;
        case EventType.Pulse:
          this.field.ring(e.x, e.y, e.value, feel.pulseRingSeconds, palette.accent, 3);
          // One click per pulse that connects, not one per crystal.
          if (e.count > 0) playSound('hit');
          break;
        case EventType.Hit:
          this.field.hitCrystal(e.slot);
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
    if (shakePx > 0) {
      // Camera shake takes a fraction of the view per axis; this makes it whole pixels.
      this.shake.set(shakePx / this.scale.width, shakePx / this.scale.height);
      this.cameras.main.shake(feel.shakeSeconds * 1000, this.shake, true);
    }
  }
}
