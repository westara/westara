import type { IllustrationName } from "@/lib/captain/brand/illustration-shared";

/**
 * Learn tiles for Hilfe & Lernen topic cards.
 * Section ids follow the product grid. `sparen` stays on the savings article.
 */
export const HELP_SECTION_ART = {
  start: "erste-schritte",
  privacy: "datenschutz",
  household: "budget",
  contracts: "vertraege",
  ais: "open-banking",
  portfolio: "aktiendepot",
  accounts: "konten",
  illiquid: "sachwerte",
  // Shares the savings tile until the calculators get their own learn art.
  calculators: "sparen",
  import: "import",
  prices: "live-kurse",
  ai: "westara-fragen",
  mcp: "ki-clients",
  radar: "beobachtung",
  currency: "waehrungen",
  bitcoin: "bitcoin",
  selfhost: "selfhost",
} as const satisfies Record<string, IllustrationName>;

/** Savings goals have no product list yet. The guide carries the learn tile. */
export const HELP_ARTICLE_ART = {
  "household-savings-goals": "sparen",
} as const satisfies Record<string, IllustrationName>;

export function helpSectionArt(sectionId: string): IllustrationName | null {
  if (sectionId in HELP_SECTION_ART) {
    return HELP_SECTION_ART[sectionId as keyof typeof HELP_SECTION_ART];
  }
  return null;
}

/** Grid topic ids with no learn SVG, in grid order. */
export function helpTopicsMissingArt(sectionIds: readonly string[]): string[] {
  return sectionIds.filter((id) => helpSectionArt(id) == null);
}

export function helpArticleArt(itemId: string): IllustrationName | null {
  if (itemId in HELP_ARTICLE_ART) {
    return HELP_ARTICLE_ART[itemId as keyof typeof HELP_ARTICLE_ART];
  }
  return null;
}
