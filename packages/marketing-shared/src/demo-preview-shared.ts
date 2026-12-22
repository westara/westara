/** Illustrative preview numbers for marketing Bridge / household mocks. */

export const MARKETING_BRIDGE_DEMO = {
  totalAum: 231_000,
  dayChange: 1_560,
  dayChangePct: 0.68,
  baseCurrency: "EUR",
  treasury: {
    equitiesValue: 132_000,
    equitiesPct: 57.1,
    cashValue: 33_600,
    cashPct: 14.6,
    btcValue: 65_500,
    btcPct: 28.4,
  },
  allocation: [
    {
      key: "equity" as const,
      value: 131_900,
      pct: 57.1,
      fill: "hsl(217 72% 52%)",
    },
    {
      key: "bitcoin" as const,
      value: 65_500,
      pct: 28.4,
      fill: "hsl(43 96% 56%)",
    },
    {
      key: "cash" as const,
      value: 33_600,
      pct: 14.6,
      fill: "hsl(215 16% 52%)",
    },
  ],
  heatmap: [
    { symbol: "BTC", score: 74, weightPct: 22.1 },
    { symbol: "AMZN", score: 72, weightPct: 14.0 },
    { symbol: "ASML", score: 68, weightPct: 9.0 },
    { symbol: "SAP", score: 61, weightPct: 7.0 },
  ],
  /**
   * Paths “Anlagen” stage — largest positions by weight (Holdings mode).
   * Distinct from hero Categories donut (listing market).
   */
  holdingsByWeight: [
    {
      key: "btc" as const,
      symbol: "BTC",
      value: 51_000,
      weightPct: 22.1,
      fill: "hsl(32 72% 48%)",
    },
    {
      key: "amzn" as const,
      symbol: "AMZN",
      value: 32_400,
      weightPct: 14.0,
      fill: "hsl(280 32% 48%)",
    },
    {
      key: "asml" as const,
      symbol: "ASML",
      value: 20_800,
      weightPct: 9.0,
      fill: "hsl(217 40% 48%)",
    },
    {
      key: "sap" as const,
      symbol: "SAP",
      value: 16_200,
      weightPct: 7.0,
      fill: "hsl(152 28% 38%)",
    },
    {
      key: "other" as const,
      symbol: "Other",
      value: 110_600,
      weightPct: 47.9,
      fill: "hsl(32 8% 58%)",
    },
  ],
} as const;

/**
 * Hero phone slide 0 — three books that sum to `MARKETING_BRIDGE_DEMO.totalAum`.
 * Bridge DNA has cash / equities / BTC but no illiquid row. This display split
 * is illustrative so Übersicht can show Konten + Depot + Immobilie without a
 * new AUM. Do not use these figures as live books.
 */
export const MARKETING_HERO_JOIN_DEMO = {
  cash: 34_200,
  /** Securities + Bitcoin (BTC is nested under Depot, not a fourth book). */
  depot: 168_400,
  property: 28_400,
} as const;

export const MARKETING_HERO_PHONE_SLIDE_COUNT = 3;
export const MARKETING_HERO_PHONE_AUTOPLAY_MS = 5500;

/** Fake tab-bar index per slide: Overview · (Accounts unused) · Investments · Spending. */
export const MARKETING_HERO_PHONE_SLIDE_TAB_INDEX = [0, 3, 2] as const;

export function nextMarketingHeroPhoneSlide(
  index: number,
  count: number = MARKETING_HERO_PHONE_SLIDE_COUNT,
): number {
  return (index + 1) % count;
}

export function prevMarketingHeroPhoneSlide(
  index: number,
  count: number = MARKETING_HERO_PHONE_SLIDE_COUNT,
): number {
  return (index - 1 + count) % count;
}

export function shouldAutoplayHeroPhone(reduceMotion: boolean): boolean {
  return !reduceMotion;
}

/**
 * Hero floating-dashboard numbers (illustrative — distinct from Bridge DNA).
 * Matches the flagship device mock: net worth, mix, cash flow, recent activity.
 */
export const MARKETING_HERO_DASHBOARD_DEMO = {
  netWorth: 231_000,
  netWorthDeltaPct: 0.7,
  allocationTotal: 231_000,
  cashFlow: 2_390,
  inflow: 4_800,
  outflow: 2_410,
  slices: [
    { key: "etfs" as const, pct: 58, fill: "#c4a035" },
    { key: "stocks" as const, pct: 22, fill: "#e08a2a" },
    { key: "bonds" as const, pct: 14, fill: "#8a9199" },
    { key: "crypto" as const, pct: 6, fill: "#6b5344" },
  ],
  /** Relative bar heights for the 7-month cash-flow spark (0–1). */
  cashBars: [0.55, 0.38, 0.62, 0.48, 0.7, 0.44, 0.58],
  activities: [
    { key: "salary" as const, amount: 4_800 },
    { key: "invest" as const, amount: -27 },
    { key: "card" as const, amount: -10 },
  ],
} as const;

/** Compact jobs-band wells — illustrative, household-scale, no logos. */
export const MARKETING_JOBS_DEMO = {
  recurring: [
    { id: "apple" as const, amount: 10, cadence: "monthly" as const },
    { id: "netflix" as const, amount: 13, cadence: "monthly" as const },
    { id: "liability" as const, amount: 69, cadence: "yearly" as const },
  ],
  categories: [
    { id: "rewe" as const, amount: -27 },
    { id: "bahn" as const, amount: -14 },
    { id: "apple" as const, amount: -10 },
  ],
} as const;

export const MARKETING_HOUSEHOLD_DEMO = {
  incomeActual: 4_800,
  incomePlanned: 6_200,
  expenseActual: 2_410,
  expensePlanned: 4_850,
  netActual: 2_390,
  expenseSpentPct: 50,
  categories: [
    {
      id: "rent" as const,
      actual: 1_200,
      planned: 1_200,
      spentPct: 100,
      swatch: "hsl(217 40% 48%)",
    },
    {
      id: "groceries" as const,
      actual: 380,
      planned: 520,
      spentPct: 73,
      swatch: "hsl(152 35% 40%)",
    },
    {
      id: "transport" as const,
      actual: 145,
      planned: 280,
      spentPct: 52,
      swatch: "hsl(43 55% 45%)",
    },
    {
      id: "childcare" as const,
      actual: 455,
      planned: 480,
      spentPct: 95,
      swatch: "hsl(280 30% 50%)",
    },
  ],
} as const;

/**
 * Grouping only — `en-DE` currency style is ICU-unstable (Node `€231,000`,
 * Chromium often falls back to the browser locale → `231.000 €` and hydrates badly).
 */
const MARKETING_EUR_GROUP = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
  useGrouping: true,
});

export function formatMarketingEur(value: number): string {
  return `€${MARKETING_EUR_GROUP.format(value)}`;
}

export function formatMarketingSignedEur(value: number): string {
  const abs = formatMarketingEur(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `−${abs}`;
  return abs;
}

export function formatMarketingPct(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}
