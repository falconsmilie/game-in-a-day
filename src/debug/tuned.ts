import { balance } from '../rules/balance';

/**
 * The values the tuning panel edits, in the shape of `balance`, so the "Copy as JSON" text
 * can be pasted back as the new defaults. `feel` is copied whole: every feel value has a
 * slider.
 */
export function tunedValues() {
  return {
    pulse: {
      interval: balance.pulse.interval,
      damage: balance.pulse.damage,
      radius: balance.pulse.radius,
    },
    spawn: { rate: balance.spawn.rate, fieldCap: balance.spawn.fieldCap },
    shards: { magnetRadius: balance.shards.magnetRadius },
    combo: { window: balance.combo.window },
    feel: { ...balance.feel, volumes: { ...balance.feel.volumes } },
  };
}
