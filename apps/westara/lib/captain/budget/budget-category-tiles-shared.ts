/**
 * Category leading-tile contract — product default on Ist lists.
 * Glyphs stay Westara monoline (`resolveBudgetCategoryIconKey`).
 * Tints are flow-first: gold = income (same as Ist amounts). Spend never
 * uses gold, BTC orange, or P&L green. Spend groups follow Apple Card
 * buckets in Westara-safe hues. `logoUrl` unused in product.
 */

import {
  type BudgetCategoryIconKey,
  resolveBudgetCategoryIconKey,
} from "@/lib/captain/budget/budget-category-icons-shared";

/** Visual tones. `wash` is the product default; `plain` is the previous glyph. */
export const CATEGORY_TILE_TONES = ["plain", "wash", "saturated"] as const;

export type CategoryTileTone = (typeof CATEGORY_TILE_TONES)[number];

/** Product Ist lists — muted wash + darker same-hue glyph. */
export const BUDGET_CATEGORY_TILE_PRODUCT_TONE: CategoryTileTone = "wash";

/**
 * Lab variant ids shown side-by-side.
 * 0 = previous glyph-only · A = product default (wash) · B = saturated fill ·
 * C = A with optional merchant-logo slot (lab only).
 */
export const CATEGORY_TILE_VARIANT_IDS = ["0", "A", "B", "C"] as const;

export type CategoryTileVariantId = (typeof CATEGORY_TILE_VARIANT_IDS)[number];

export const CATEGORY_TILE_TINT_IDS = [
  "gold",
  "goldDim",
  "food",
  "shop",
  "leisure",
  "daily",
  "services",
  "rose",
  "crimson",
  "navy",
  "move",
] as const;

export type CategoryTileTintId = (typeof CATEGORY_TILE_TINT_IDS)[number];

/** Income tints — must match Ist amount gold. Spend must not use these. */
export const CATEGORY_TILE_INCOME_TINTS = ["gold", "goldDim"] as const;

/** CSS vars — gold income plus Wallet-bucket spend hues (quiet, not iOS neon). */
export const CATEGORY_TILE_TINT_CSS: Record<CategoryTileTintId, string> = {
  gold: "var(--captain-gold)",
  goldDim: "var(--captain-gold-dim)",
  food: "var(--captain-tile-food)",
  shop: "var(--captain-tile-shop)",
  leisure: "var(--captain-tile-leisure)",
  daily: "var(--captain-tile-daily)",
  services: "var(--captain-tile-services)",
  rose: "var(--captain-tile-rose)",
  crimson: "var(--captain-crimson)",
  navy: "var(--captain-tile-navy)",
  move: "var(--captain-tile-move)",
};

export function categoryTileTintVarName(id: CategoryTileTintId): string {
  const css = CATEGORY_TILE_TINT_CSS[id];
  const match = /^var\((--[^)]+)\)$/.exec(css);
  return match?.[1] ?? css;
}

/**
 * Apple Card spend buckets → Westara tint. Income gold is not in this list.
 * `home` has no Wallet counterpart (DE housing). `other` is Wallet Other.
 */
export type CategoryTileWalletAppleKey =
  | "food"
  | "shop"
  | "travel"
  | "transit"
  | "services"
  | "entertainment"
  | "health"
  | "home"
  | "other";

export const CATEGORY_TILE_WALLET_ROWS: readonly {
  appleKey: CategoryTileWalletAppleKey;
  tint: Exclude<CategoryTileTintId, "gold" | "goldDim">;
}[] = [
  { appleKey: "food", tint: "food" },
  { appleKey: "shop", tint: "shop" },
  { appleKey: "travel", tint: "leisure" },
  { appleKey: "transit", tint: "daily" },
  { appleKey: "services", tint: "services" },
  { appleKey: "entertainment", tint: "rose" },
  { appleKey: "health", tint: "crimson" },
  { appleKey: "home", tint: "navy" },
  { appleKey: "other", tint: "move" },
];

/**
 * Engineering lock vs Wallet’s ~36px leading tile.
 * 32px / 8px radius / 18px glyph — quieter on cream paper, larger than the
 * 24px account-type well. Stroke stays the Westara pack (1.5).
 */
export const WESTARA_CATEGORY_TILE_DESIGN = {
  sizePx: 32,
  radiusPx: 8,
  glyphPx: 18,
  strokeWidth: 1.5,
  sizeClass: "size-8",
  radiusClass: "rounded-lg",
  glyphClass: "size-[1.125rem]",
  /** Wash fill: color-mix tint onto --background. */
  washMixPct: 18,
  /** Wash glyph: mix tint toward --foreground (darker same hue on cream). */
  glyphMixPct: 78,
  pack: "westara" as const,
} as const;

/**
 * Wallet-like spend buckets in Westara-safe hues. Income is always gold.
 *
 * food terracotta · shop ochre · leisure teal (travel) · daily blue (transit) ·
 * services plum · rose (entertainment) · crimson (health only) · navy (home) ·
 * move slate (bookkeeping). Collisions inside a bucket are expected.
 */
export const CATEGORY_TILE_TINT_BY_KEY: Record<
  BudgetCategoryIconKey,
  CategoryTileTintId
> = {
  restaurants: "food",
  groceries: "shop",
  clothing: "shop",
  traveling: "leisure",
  transport: "daily",
  utilities: "services",
  insurance: "services",
  subscriptions: "services",
  fees: "services",
  childcareSchool: "services",
  entertainment: "rose",
  giftsEvents: "rose",
  donations: "rose",
  healthMedical: "crimson",
  rent: "navy",
  homeRepairs: "navy",
  projects: "navy",
  savings: "move",
  debtRepayment: "move",
  accountTransfer: "move",
  miscellaneous: "move",
  other: "move",
  fallback: "move",
  salaryFullTime: "gold",
  salaryPartTime: "gold",
  dividendsInterest: "gold",
  governmentBenefits: "gold",
  capitalReturns: "gold",
  otherIncome: "gold",
  assetSaleProceeds: "gold",
  transfersIn: "goldDim",
  refunds: "goldDim",
};

export function resolveCategoryTileTintId(
  category: string,
): CategoryTileTintId {
  return CATEGORY_TILE_TINT_BY_KEY[resolveBudgetCategoryIconKey(category)];
}

export function categoryTileTintCss(category: string): string {
  return CATEGORY_TILE_TINT_CSS[resolveCategoryTileTintId(category)];
}
