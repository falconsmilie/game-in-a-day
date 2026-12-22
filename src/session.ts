/**
 * Values that last for the page session and are not saved. The saved game state is in
 * store.ts; this is the place for debug overrides.
 */
export const session = {
  /** When set, every run uses this seed. Otherwise each run gets a fresh one. */
  seedOverride: null as number | null,
  /** Multiplies game time. The debug hook and the smoke tests change it. */
  timeScale: 1,
  /** Runs started this session, mixed into fresh seeds. */
  runsStarted: 0,
};
