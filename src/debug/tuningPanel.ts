import { Pane } from 'tweakpane';
import { balance } from '../rules/balance';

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

/** The values the panel edits, in the shape of `balance`, ready to paste back. */
function tunedValues() {
  return {
    pulse: {
      interval: balance.pulse.interval,
      damage: balance.pulse.damage,
      radius: balance.pulse.radius,
    },
    spawn: { rate: balance.spawn.rate, fieldCap: balance.spawn.fieldCap },
    shards: { magnetRadius: balance.shards.magnetRadius },
    combo: { window: balance.combo.window },
    feel: { shatterShake: balance.feel.shatterShake, blastShake: balance.feel.blastShake },
  };
}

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

/** Dev-only panel with live sliders for the run rules (SPEC section 12). */
export function installTuningPanel(actions: TuningPanelActions): void {
  const pane = new Pane({ title: 'Tuning' }) as unknown as PanelFolder;
  const slider = <T extends object>(
    folder: PanelFolder,
    target: T,
    key: keyof T & string,
    options: SliderOptions,
  ) => folder.addBinding(target, key, options).on('change', actions.onChange);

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

  const feel = pane.addFolder({ title: 'Shake' });
  slider(feel, balance.feel, 'shatterShake', { label: 'shatter px', min: 0, max: 10, step: 0.5 });
  slider(feel, balance.feel, 'blastShake', { label: 'blast px', min: 0, max: 16, step: 0.5 });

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
