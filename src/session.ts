/**
 * Values that last for the page session and are not saved. Milestone 2 adds the saved
 * game state; this stays the place for debug overrides.
 */
export const session = {
  /** When set, every run uses this seed. Otherwise each run gets a fresh one. */
  seedOverride: null as number | null,
  /** Multiplies game time. The debug hook and the smoke tests change it. */
  timeScale: 1,
  muted: false,
  /** Runs started this session, mixed into fresh seeds. */
  runsStarted: 0,
};
