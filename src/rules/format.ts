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

/** A length of time: 754 s -> "12:34", 3723 s -> "1:02:03". Fractions are dropped. */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = pad(whole % 60);
  return hours > 0 ? `${hours}:${pad(minutes)}:${rest}` : `${minutes}:${rest}`;
}

/**
 * A damage number: 0.5 -> "0.5", 3 -> "3", 12.7 -> "12", 1234 -> "1.23k". Small hits keep
 * one decimal, because half a point of damage is common early on. Rounded down, like
 * every other number.
 */
export function formatDamage(value: number): string {
  if (!(value > 0)) return '0';
  if (value >= 10) return formatNumber(value);
  const tenths = Math.floor(value * 10 + 1e-9);
  return tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1);
}
