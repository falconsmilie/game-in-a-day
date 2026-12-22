import { balance } from '../rules/balance';
import { CRYSTAL_KINDS } from '../rules/crystals';
import { createRng, nextFloat } from '../rules/rng';
import { MAX_PIECES, placeCrystal, placePiece, type RunState } from '../rules/run';
import { type Levels, UPGRADES, zeroLevels } from '../rules/upgrades';
import type { FieldView } from '../view/fieldView';

/** The worst-case field of SPEC section 13. The upgrades themselves stop at 52 and the Core. */
export const WORST_CASE_CRYSTALS = 54;
/** The run's timer is held at or above this, so the scene lasts until it is switched off. */
const HOLD_SECONDS = 20;

/** Its own generator: the scene must not disturb a run's randomness, or use Math.random. */
const rng = createRng(54_400_600);

/** Every kind that spawns by weight, so the field has the large late-game crystals too. */
const KINDS: number[] = [];
for (let i = 0; i < CRYSTAL_KINDS.length; i++) {
  if (CRYSTAL_KINDS[i].weight > 0) KINDS.push(i);
}

/** Every upgrade at its maximum, without Core Breaker: the strongest player on a plain field. */
export function worstCaseLevels(): Levels {
  const levels = zeroLevels();
  for (const def of UPGRADES) {
    if (def.branch !== 'capstone') levels[def.id] = def.maxLevel;
  }
  return levels;
}

/**
 * Tops the run up to the worst case after every frame's steps: 54 crystals, every shard piece
 * slot and every particle slot in use. A maxed player clears crystals and pieces as fast as they
 * appear, so the load is kept up, not set once. Pieces are worth nothing, and the Run scene
 * never banks this run.
 */
export function holdWorstCase(state: RunState, field: FieldView): void {
  if (state.timeLeft < HOLD_SECONDS) state.timeLeft = HOLD_SECONDS;

  const { width, height, hudHeight, margin } = balance.field;
  const spanX = width - margin * 2;
  const spanY = height - hudHeight - margin * 2;
  while (state.crystalCount < WORST_CASE_CRYSTALS) {
    const kind = KINDS[Math.floor(nextFloat(rng) * KINDS.length)];
    const x = margin + nextFloat(rng) * spanX;
    const y = hudHeight + margin + nextFloat(rng) * spanY;
    const slot = placeCrystal(state, kind, x, y);
    if (slot < 0) break;
    // The step that follows clears the event buffer, so the view is told here.
    field.showCrystal(slot, kind, state.crystals[slot].id, x, y);
  }
  while (state.pieceCount < MAX_PIECES) {
    const x = nextFloat(rng) * width;
    const y = hudHeight + nextFloat(rng) * (height - hudHeight);
    if (!placePiece(state, x, y, 0)) break;
  }
  field.fillParticles(margin + nextFloat(rng) * spanX, hudHeight + margin + nextFloat(rng) * spanY);
}
