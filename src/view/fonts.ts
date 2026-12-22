// Self-hosted through Fontsource (SPEC section 7). Only the Latin subsets and the weights
// the game uses are imported, so nothing else is bundled.
import '@fontsource/jetbrains-mono/latin-700.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';

/** One entry per face in the CSS above, in the form `document.fonts.load` takes. */
const FACES = [
  '500 16px Rajdhani',
  '600 16px Rajdhani',
  '700 16px Rajdhani',
  '700 16px "JetBrains Mono"',
];
/** The game starts with fallback fonts if the real ones take longer than this. */
const TIMEOUT_MS = 3000;

/**
 * Waits for the web fonts. A browser only fetches a CSS font when something uses it, and a
 * Phaser Text drawn before the font arrives keeps the fallback font for good, so this has
 * to finish before the first Text is made. Resolves to false, never rejects, when the
 * fonts could not be loaded in time: the game is playable in the fallback fonts.
 */
export async function loadFonts(): Promise<boolean> {
  if (!('fonts' in document)) return false;
  const loaded = Promise.all(FACES.map((face) => document.fonts.load(face))).then(
    (faces) => faces.every((found) => found.length > 0),
    () => false,
  );
  const timedOut = new Promise<boolean>((resolve) => {
    window.setTimeout(() => resolve(false), TIMEOUT_MS);
  });
  return Promise.race([loaded, timedOut]);
}
