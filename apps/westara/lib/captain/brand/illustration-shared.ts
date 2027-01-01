/**
 * Decorative app illustrations. One gold accent, no words in the file.
 * Light and dark are separate SVGs so the strokes stay on the contrast table.
 * Each paper tone is `var(--art-…, #brown)`: `app/globals.css` sets them for the
 * palettes that are not brown.
 */

export const ILLUSTRATION_GROUPS = ["empty", "learn", "notify"] as const;

export type IllustrationGroup = (typeof ILLUSTRATION_GROUPS)[number];

export const ILLUSTRATION_NAMES = [
  "all-done",
  "no-bank",
  "no-bookings",
  "no-cash",
  "no-budget",
  "no-contracts",
  "no-goals",
  "no-reports",
  "search-no-results",
  "budget",
  "datenschutz",
  "konten",
  "sparen",
  "vertraege",
  "erste-schritte",
  "open-banking",
  "aktiendepot",
  "sachwerte",
  "import",
  "live-kurse",
  "westara-fragen",
  "ki-clients",
  "beobachtung",
  "waehrungen",
  "bitcoin",
  "selfhost",
  "placeholder",
  "budget-warning",
  "contract-renewal",
  "new-report",
  "savings-goal-reached",
  "security",
  "sync-problem",
] as const;

export type IllustrationName = (typeof ILLUSTRATION_NAMES)[number];

export const ILLUSTRATION_GROUP: Record<IllustrationName, IllustrationGroup> = {
  "all-done": "empty",
  "no-bank": "empty",
  "no-bookings": "empty",
  "no-cash": "empty",
  "no-budget": "empty",
  "no-contracts": "empty",
  "no-goals": "empty",
  "no-reports": "empty",
  "search-no-results": "empty",
  budget: "learn",
  datenschutz: "learn",
  konten: "learn",
  sparen: "learn",
  vertraege: "learn",
  "erste-schritte": "learn",
  "open-banking": "learn",
  aktiendepot: "learn",
  sachwerte: "learn",
  import: "learn",
  "live-kurse": "learn",
  "westara-fragen": "learn",
  "ki-clients": "learn",
  beobachtung: "learn",
  waehrungen: "learn",
  bitcoin: "learn",
  selfhost: "learn",
  placeholder: "learn",
  "budget-warning": "notify",
  "contract-renewal": "notify",
  "new-report": "notify",
  "savings-goal-reached": "notify",
  security: "notify",
  "sync-problem": "notify",
};

/** The `id` every file carries, so a page can draw it with `<use>`. */
export const ILLUSTRATION_ROOT_ID = "art";

export function illustrationSrc(
  name: IllustrationName,
  theme: "light" | "dark",
): string {
  return `/illustrations/${ILLUSTRATION_GROUP[name]}/${name}-${theme}.svg`;
}
