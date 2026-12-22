const SUFFIXES = ['', 'k', 'M', 'B', 'T'];

/**
 * Compact number for display: 999 -> "999", 1234 -> "1.23k", 1234567 -> "1.23M".
 * Three significant digits, always rounded down so the display never overstates.
 */
export function formatNumber(value: number): string {
  const n = Math.max(0, Math.floor(value));
  if (n < 1000) return String(n);

  let tier = 0;
  let unit = 1;
  while (n >= unit * 1000 && tier < SUFFIXES.length - 1) {
    unit *= 1000;
    tier++;
  }

  const whole = n / unit;
  const digits = whole >= 100 ? 0 : whole >= 10 ? 1 : 2;
  const factor = 10 ** digits;
  // Divide by an exact integer so 1150 gives 1.15 and not 1.149999.
  const truncated = Math.floor(n / (unit / factor)) / factor;
  return truncated.toFixed(digits) + SUFFIXES[tier];
}
