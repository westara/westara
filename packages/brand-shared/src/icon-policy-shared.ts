/**
 * Product icon language — non-negotiable split for agents and designers.
 * Budget categories: Westara symbols. Nav / bar / AI chrome: Lucide.
 * Account-type marks stay Lucide.
 */

export const WESTARA_ICON_POLICY = {
  budgetCategories: {
    pack: "westara-monoline" as const,
    strokeWidth: 1.5,
    viewBox: 24,
    color: "currentColor",
    productDefault: true,
    sourceHint:
      "apps/westara/components/captain/budget/budget-category-westara-icons.tsx",
    resolverHint:
      "apps/westara/lib/captain/budget/budget-category-icons-shared.ts",
  },
  productChrome: {
    pack: "lucide" as const,
    typicalStrokeWidth: 1.75,
    color: "currentColor",
    surfaces: [
      "nav",
      "captains-bar",
      "ai",
      "sheets",
      "tables-actions",
    ] as const,
    sourceHint:
      "lucide-react via captain-nav / captains-bar / captain-ai-icons",
  },
  /** Never invent a third icon family for product chrome without a PR + UI_GUIDELINES update. */
  forbidParallelPacks: true,
  guidelines: "docs/ui-guidelines.md — density & icons · Brand Lab #icons",
} as const;

export type WestaraIconPack =
  | typeof WESTARA_ICON_POLICY.budgetCategories.pack
  | typeof WESTARA_ICON_POLICY.productChrome.pack;
