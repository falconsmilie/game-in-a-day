import { balance } from '../rules/balance';

/**
 * Whether a hit shows a floating damage number (SPEC section 8): only a crit, or a hit
 * that takes at least `damageNumberShare` of the crystal's max HP. Chip damage on a big
 * crystal stays quiet, so the numbers that do show mean something.
 */
export function showsDamageNumber(damage: number, maxHp: number, crit: boolean): boolean {
  return crit || damage >= maxHp * balance.feel.damageNumberShare;
}
