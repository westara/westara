/**
 * Category leading-tile contract — product default on Ist lists.
 * Glyphs stay Westara monoline (`resolveBudgetCategoryIconKey`).
 * Tints are flow-first: gold = income (same as Ist amounts). Spend never
 * uses gold, BTC orange, or P&L green. Twelve fills total (2 income golds +
 * 10 spend/bookkeeping hues), spaced for >= 19 CIELAB dE and >= 4:1 WCAG
 * glyph contrast day and night. `logoUrl` unused in product.
 */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetCategoryIconKey,
  resolveBudgetCategoryIconKey,
} from "@/lib/captain/budget/budget-category-icons-shared";

/** Visual tones. `saturated` is the product default; `plain` is glyph only. */
export const CATEGORY_TILE_TONES = ["plain", "saturated"] as const;

export type CategoryTileTone = (typeof CATEGORY_TILE_TONES)[number];

/** Product lists — solid warm tile, cream glyph (dark glyph on gold). */
export const BUDGET_CATEGORY_TILE_PRODUCT_TONE: CategoryTileTone = "saturated";

export const CATEGORY_TILE_TINT_IDS = [
  "gold",
  "goldDim",
  "food",
  "groceries",
  "lifestyle",
  "leisure",
  "daily",
  "navy",
  "services",
  "rose",
  "crimson",
  "move",
] as const;

export type CategoryTileTintId = (typeof CATEGORY_TILE_TINT_IDS)[number];

/** Income tints — must match Ist amount gold. Spend must not use these. */
export const CATEGORY_TILE_INCOME_TINTS = ["gold", "goldDim"] as const;

/** Bars, chips and slices — gold income plus 10 spend/bookkeeping hues. */
export const CATEGORY_TILE_TINT_CSS: Record<CategoryTileTintId, string> = {
  gold: "var(--captain-gold)",
  goldDim: "var(--captain-gold-dim)",
  food: "var(--captain-tile-food)",
  groceries: "var(--captain-tile-groceries)",
  lifestyle: "var(--captain-tile-lifestyle)",
  leisure: "var(--captain-tile-leisure)",
  daily: "var(--captain-tile-daily)",
  navy: "var(--captain-tile-navy)",
  services: "var(--captain-tile-services)",
  rose: "var(--captain-tile-rose)",
  crimson: "var(--captain-crimson)",
  move: "var(--captain-tile-move)",
};

/** Solid tile fills: same hues, held dark enough at night for the glyph. */
export const CATEGORY_TILE_FILL_CSS: Record<CategoryTileTintId, string> = {
  gold: "var(--captain-tile-fill-gold)",
  goldDim: "var(--captain-tile-fill-gold-dim)",
  food: "var(--captain-tile-fill-food)",
  groceries: "var(--captain-tile-fill-groceries)",
  lifestyle: "var(--captain-tile-fill-lifestyle)",
  leisure: "var(--captain-tile-fill-leisure)",
  daily: "var(--captain-tile-fill-daily)",
  navy: "var(--captain-tile-fill-navy)",
  services: "var(--captain-tile-fill-services)",
  rose: "var(--captain-tile-fill-rose)",
  crimson: "var(--captain-tile-fill-crimson)",
  move: "var(--captain-tile-fill-move)",
};

export type CategoryTilePaletteMeta = {
  id: CategoryTileTintId;
  hueName: string;
  role: string;
  flowGroup: "income" | "spend";
  dayFillHsl: string;
  nightFillHsl: string;
  sampleCategory: string;
  sampleFlow?: BudgetFlow;
};

/** Single source for Ops Taxonomy Colors tab and CSS drift checks. */
export const CATEGORY_TILE_PALETTE_META: readonly CategoryTilePaletteMeta[] = [
  {
    id: "gold",
    hueName: "Gold",
    role: "Earned & investment income",
    flowGroup: "income",
    dayFillHsl: "hsl(43 72% 50%)",
    nightFillHsl: "hsl(43 72% 54%)",
    sampleCategory: "Salary — Full-time",
    sampleFlow: "income",
  },
  {
    id: "goldDim",
    hueName: "Muted Gold",
    role: "Pass-through & other income",
    flowGroup: "income",
    dayFillHsl: "hsl(42 46% 56%)",
    nightFillHsl: "hsl(42 46% 58%)",
    sampleCategory: "Transfers In",
    sampleFlow: "income",
  },
  {
    id: "food",
    hueName: "Terracotta",
    role: "Dining out",
    flowGroup: "spend",
    dayFillHsl: "hsl(16 62% 46%)",
    nightFillHsl: "hsl(16 58% 49%)",
    sampleCategory: "Restaurants",
    sampleFlow: "expense",
  },
  {
    id: "groceries",
    hueName: "Olive",
    role: "Everyday groceries",
    flowGroup: "spend",
    dayFillHsl: "hsl(76 46% 34%)",
    nightFillHsl: "hsl(76 42% 36%)",
    sampleCategory: "Groceries",
    sampleFlow: "expense",
  },
  {
    id: "lifestyle",
    hueName: "Muted Sage",
    role: "Personal & family",
    flowGroup: "spend",
    dayFillHsl: "hsl(122 34% 33%)",
    nightFillHsl: "hsl(122 31% 37%)",
    sampleCategory: "Childcare & School",
    sampleFlow: "expense",
  },
  {
    id: "leisure",
    hueName: "Petrol",
    role: "Travel",
    flowGroup: "spend",
    dayFillHsl: "hsl(178 52% 30%)",
    nightFillHsl: "hsl(178 46% 34%)",
    sampleCategory: "Traveling",
    sampleFlow: "expense",
  },
  {
    id: "daily",
    hueName: "Cerulean",
    role: "Mobility",
    flowGroup: "spend",
    dayFillHsl: "hsl(202 54% 40%)",
    nightFillHsl: "hsl(202 50% 44%)",
    sampleCategory: "Transport",
    sampleFlow: "expense",
  },
  {
    id: "navy",
    hueName: "Indigo",
    role: "Home & housing",
    flowGroup: "spend",
    dayFillHsl: "hsl(232 42% 44%)",
    nightFillHsl: "hsl(232 38% 50%)",
    sampleCategory: "Rent",
    sampleFlow: "expense",
  },
  {
    id: "services",
    hueName: "Plum",
    role: "Contracts & debt",
    flowGroup: "spend",
    dayFillHsl: "hsl(286 34% 43%)",
    nightFillHsl: "hsl(286 32% 48%)",
    sampleCategory: "Insurance",
    sampleFlow: "expense",
  },
  {
    id: "rose",
    hueName: "Berry",
    role: "Fun & giving",
    flowGroup: "spend",
    dayFillHsl: "hsl(326 52% 46%)",
    nightFillHsl: "hsl(326 48% 50%)",
    sampleCategory: "Entertainment & Sport",
    sampleFlow: "expense",
  },
  {
    id: "crimson",
    hueName: "Crimson",
    role: "Health only",
    flowGroup: "spend",
    dayFillHsl: "hsl(358 62% 43%)",
    nightFillHsl: "hsl(358 56% 48%)",
    sampleCategory: "Health & Medical",
    sampleFlow: "expense",
  },
  {
    id: "move",
    hueName: "Taupe",
    role: "Reserves, transfers & neutral",
    flowGroup: "spend",
    dayFillHsl: "hsl(24 16% 44%)",
    nightFillHsl: "hsl(24 15% 48%)",
    sampleCategory: "Account transfer",
    sampleFlow: "expense",
  },
] as const;

export function categoryTileTintVarName(id: CategoryTileTintId): string {
  const css = CATEGORY_TILE_TINT_CSS[id];
  const match = /^var\((--[^)]+)\)$/.exec(css);
  return match?.[1] ?? css;
}

/**
 * Spend buckets -> Westara tint. Income gold is not in this list.
 * `home` and `lifestyle` extend the classic Wallet set for DE household budgets.
 */
export type CategoryTileWalletAppleKey =
  | "food"
  | "groceries"
  | "lifestyle"
  | "travel"
  | "transit"
  | "home"
  | "services"
  | "entertainment"
  | "health"
  | "other";

export const CATEGORY_TILE_WALLET_ROWS: readonly {
  appleKey: CategoryTileWalletAppleKey;
  tint: Exclude<CategoryTileTintId, "gold" | "goldDim">;
}[] = [
  { appleKey: "food", tint: "food" },
  { appleKey: "groceries", tint: "groceries" },
  { appleKey: "lifestyle", tint: "lifestyle" },
  { appleKey: "travel", tint: "leisure" },
  { appleKey: "transit", tint: "daily" },
  { appleKey: "home", tint: "navy" },
  { appleKey: "services", tint: "services" },
  { appleKey: "entertainment", tint: "rose" },
  { appleKey: "health", tint: "crimson" },
  { appleKey: "other", tint: "move" },
];

/**
 * Engineering lock vs Wallet's ~36px leading tile.
 * 32px / 8px radius / 20px glyph — quieter on cream paper, larger than the
 * 24px account-type well. Stroke is the category pack (1.6).
 */
export const WESTARA_CATEGORY_TILE_DESIGN = {
  sizePx: 32,
  radiusPx: 8,
  glyphPx: 20,
  strokeWidth: 1.6,
  sizeClass: "size-8",
  radiusClass: "rounded-lg",
  glyphClass: "size-5",
  /** Trade plates only: tint mixed onto the card. Category tiles are solid. */
  washMixPct: 18,
  /** Trade plate letters: tint mixed toward --foreground. */
  glyphMixPct: 78,
  pack: "westara" as const,
} as const;

/**
 * Twelve-fill semantic buckets in Westara-safe hues. Income is always gold.
 *
 * food terracotta · groceries olive · lifestyle muted sage (personal & family) ·
 * leisure petrol (travel) · daily cerulean (mobility) · navy indigo (home) ·
 * services plum (contracts & debt) · rose berry (fun & giving) ·
 * crimson (health only) · move taupe (reserves, transfers & neutral).
 */
export const CATEGORY_TILE_TINT_BY_KEY: Record<
  BudgetCategoryIconKey,
  CategoryTileTintId
> = {
  restaurants: "food",
  groceries: "groceries",
  clothing: "lifestyle",
  personalCare: "lifestyle",
  childcareSchool: "lifestyle",
  traveling: "leisure",
  transport: "daily",
  rent: "navy",
  utilities: "navy",
  homeRepairs: "navy",
  projects: "navy",
  insurance: "services",
  subscriptions: "services",
  fees: "services",
  debtRepayment: "services",
  entertainment: "rose",
  giftsEvents: "rose",
  donations: "rose",
  healthMedical: "crimson",
  savings: "move",
  accountTransfer: "move",
  miscellaneous: "move",
  other: "move",
  cashSpent: "move",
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

/**
 * Resolve tint for a category. Passing `flow="income"` maps ambiguous `Other`
 * and custom income labels to `goldDim` instead of spend taupe (`move`).
 * `Account transfer` stays neutral (`move`) on both flows.
 */
export function resolveCategoryTileTintId(
  category: string,
  flow?: BudgetFlow,
): CategoryTileTintId {
  const key = resolveBudgetCategoryIconKey(category);
  if (flow === "income" && (key === "other" || key === "fallback")) {
    return "goldDim";
  }
  return CATEGORY_TILE_TINT_BY_KEY[key];
}

export function categoryTileTintCss(
  category: string,
  flow?: BudgetFlow,
): string {
  return CATEGORY_TILE_TINT_CSS[resolveCategoryTileTintId(category, flow)];
}

export type CategoryTileSolidPaint = {
  backgroundColor: string;
  color: string;
};

/** Solid tile paint. Gold carries a dark glyph, every spend hue a cream one. */
export function categoryTileSolidPaint(
  category: string,
  flow?: BudgetFlow,
): CategoryTileSolidPaint {
  const id = resolveCategoryTileTintId(category, flow);
  const onGold = (CATEGORY_TILE_INCOME_TINTS as readonly string[]).includes(id);
  return {
    backgroundColor: CATEGORY_TILE_FILL_CSS[id],
    color: onGold
      ? "var(--captain-tile-ink-on-gold)"
      : "var(--captain-tile-ink)",
  };
}
