import { Pane } from 'tweakpane';
import { SOUND_NAMES } from '../audio/sounds';
import { balance } from '../rules/balance';
import { tunedValues } from './tuned';

// Tweakpane's own type declarations import from @tweakpane/core, which is not a
// dependency of this project. These interfaces cover the small part of its API used here.
interface PanelBinding {
  on(event: 'change', handler: () => void): PanelBinding;
}

interface PanelButton {
  title: string;
  on(event: 'click', handler: () => void): PanelButton;
}

interface SliderOptions {
  label: string;
  min: number;
  max: number;
  step: number;
}

interface PanelFolder {
  addBinding<T extends object>(
    target: T,
    key: keyof T & string,
    options: SliderOptions,
  ): PanelBinding;
  addButton(options: { title: string }): PanelButton;
  addFolder(options: { title: string; expanded?: boolean }): PanelFolder;
}

export interface TuningPanelActions {
  /** Called after any slider moves, so the live run can pick the new numbers up. */
  onChange(): void;
  restartRun(): void;
}

/** The key that hides and shows the panel. */
const TOGGLE_KEY = 'Backquote';
const CONTAINER_ID = 'tuning-panel';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard access can be refused; the prompt still lets the values be copied by hand.
    window.prompt('Copy the tuning values:', text);
    return false;
  }
}

/**
 * The panel sits bottom left, where no screen has a control, and starts folded to its
 * title bar. Opened, it grows upward and scrolls when it is taller than the window.
 */
function panelContainer(): HTMLElement {
  // A hot reload in dev runs this again; the panel of the old game goes first.
  document.getElementById(CONTAINER_ID)?.remove();
  const container = document.createElement('div');
  container.id = CONTAINER_ID;
  Object.assign(container.style, {
    position: 'fixed',
    left: '8px',
    bottom: '8px',
    width: '300px',
    maxHeight: 'calc(100vh - 16px)',
    overflowY: 'auto',
    zIndex: '10',
  });
  document.body.appendChild(container);
  window.addEventListener('keydown', (event) => {
    if (event.code === TOGGLE_KEY) container.hidden = !container.hidden;
  });
  return container;
}

/** Dev-only panel with live sliders for the run rules and the feel values (SPEC section 12). */
export function installTuningPanel(actions: TuningPanelActions): void {
  const pane = new Pane({
    title: 'Tuning  ( ` hides )',
    container: panelContainer(),
    expanded: false,
  }) as unknown as PanelFolder;
  const slider = <T extends object>(
    folder: PanelFolder,
    target: T,
    key: keyof T & string,
    options: SliderOptions,
  ) => folder.addBinding(target, key, options).on('change', actions.onChange);
  /** A folder that starts closed: there are too many feel sliders to show at once. */
  const closed = (title: string) => pane.addFolder({ title, expanded: false });
  const feel = balance.feel;

  const pulse = pane.addFolder({ title: 'Pulse' });
  slider(pulse, balance.pulse, 'interval', { label: 'interval s', min: 0.1, max: 1, step: 0.01 });
  slider(pulse, balance.pulse, 'damage', { label: 'damage', min: 1, max: 20, step: 1 });
  slider(pulse, balance.pulse, 'radius', { label: 'radius px', min: 30, max: 200, step: 1 });

  const field = pane.addFolder({ title: 'Field' });
  slider(field, balance.spawn, 'rate', { label: 'spawn /s', min: 0.5, max: 12, step: 0.1 });
  slider(field, balance.spawn, 'fieldCap', { label: 'field cap', min: 4, max: 54, step: 1 });

  const shards = pane.addFolder({ title: 'Shards and combo' });
  slider(shards, balance.shards, 'magnetRadius', {
    label: 'magnet px',
    min: 40,
    max: 400,
    step: 5,
  });
  slider(shards, balance.combo, 'window', { label: 'combo s', min: 0.5, max: 4, step: 0.1 });

  const shake = pane.addFolder({ title: 'Shake' });
  slider(shake, feel, 'shatterShake', { label: 'shatter px', min: 0, max: 20, step: 0.5 });
  slider(shake, feel, 'blastShake', { label: 'blast px', min: 0, max: 20, step: 0.5 });
  slider(shake, feel, 'coreBreakShake', { label: 'core break px', min: 0, max: 40, step: 1 });
  slider(shake, feel, 'shakeSeconds', { label: 'length s', min: 0, max: 0.4, step: 0.01 });

  const particles = closed('Particles');
  slider(particles, feel, 'shatterParticlesMin', {
    label: 'shatter min',
    min: 0,
    max: 30,
    step: 1,
  });
  slider(particles, feel, 'shatterParticlesMax', {
    label: 'shatter max',
    min: 0,
    max: 40,
    step: 1,
  });
  slider(particles, feel, 'gildedSparkles', { label: 'gilded', min: 0, max: 30, step: 1 });
  slider(particles, feel, 'coreBreakParticles', {
    label: 'core break',
    min: 0,
    max: 400,
    step: 10,
  });

  const flash = closed('Flash and squash');
  slider(flash, feel, 'hitFlashSeconds', { label: 'flash s', min: 0, max: 0.3, step: 0.01 });
  slider(flash, feel, 'squashSeconds', { label: 'squash s', min: 0, max: 0.4, step: 0.01 });
  slider(flash, feel, 'squashScale', { label: 'squash to', min: 0.5, max: 1, step: 0.01 });

  const rings = closed('Rings and arcs');
  slider(rings, feel, 'pulseRingSeconds', { label: 'pulse s', min: 0.05, max: 1, step: 0.01 });
  slider(rings, feel, 'blastRingSeconds', { label: 'blast s', min: 0.05, max: 1, step: 0.01 });
  slider(rings, feel, 'shockRingSeconds', { label: 'shock s', min: 0.05, max: 1, step: 0.01 });
  slider(rings, feel, 'boltSeconds', { label: 'arc s', min: 0.02, max: 0.5, step: 0.01 });

  const numbers = closed('Damage numbers');
  slider(numbers, feel, 'damageNumberShare', {
    label: 'min share of HP',
    min: 0,
    max: 1,
    step: 0.05,
  });
  slider(numbers, feel, 'damageNumberSeconds', { label: 'life s', min: 0.2, max: 2, step: 0.05 });

  const bloom = closed('Bloom');
  slider(bloom, feel, 'bloomThreshold', { label: 'threshold', min: 0, max: 1, step: 0.01 });
  slider(bloom, feel, 'bloomBlur', { label: 'blur px', min: 0, max: 6, step: 0.1 });
  slider(bloom, feel, 'bloomStrength', { label: 'strength', min: 0, max: 2, step: 0.05 });

  const core = closed('Core break');
  slider(core, feel, 'coreBreakSeconds', { label: 'length s', min: 0.5, max: 4, step: 0.1 });
  slider(core, feel, 'coreBreakSlowScale', { label: 'slow to', min: 0.05, max: 1, step: 0.05 });

  const sound = closed('Sound');
  slider(sound, feel, 'masterVolume', { label: 'master', min: 0, max: 1, step: 0.01 });
  slider(sound, feel, 'pitchComboStep', { label: 'combo per semitone', min: 1, max: 20, step: 1 });
  slider(sound, feel, 'pitchMaxSemitones', { label: 'max semitones', min: 0, max: 24, step: 1 });
  for (const name of SOUND_NAMES) {
    slider(sound, feel.volumes, name, { label: name, min: 0, max: 1, step: 0.01 });
  }

  const copy = pane.addButton({ title: 'Copy as JSON' });
  copy.on('click', () => {
    void copyText(JSON.stringify(tunedValues(), null, 2)).then((copied) => {
      copy.title = copied ? 'Copied' : 'Copy as JSON';
      window.setTimeout(() => {
        copy.title = 'Copy as JSON';
      }, 1200);
    });
  });
  pane.addButton({ title: 'Restart run' }).on('click', actions.restartRun);
}
