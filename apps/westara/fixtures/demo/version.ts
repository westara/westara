/** Bump when a scenario’s meaning changes and old databases must be reseeded. */
export const DEMO_DATASET_VERSION = 2;

/** Fixed clock for fixtures and tests. Not “now”. */
export const DEMO_CLOCK_ISO = "2026-10-03T12:00:00.000Z";

export const DEMO_CLOCK = new Date(DEMO_CLOCK_ISO);

/** ISO date (UTC) offset from {@link DEMO_CLOCK} by whole days. */
export function demoDay(offsetDays: number): string {
  const at = new Date(DEMO_CLOCK.getTime() + offsetDays * 86_400_000);
  return at.toISOString().slice(0, 10);
}

/** ISO timestamp offset from the demo clock. */
export function demoInstant(offsetDays: number): string {
  return new Date(DEMO_CLOCK.getTime() + offsetDays * 86_400_000).toISOString();
}
