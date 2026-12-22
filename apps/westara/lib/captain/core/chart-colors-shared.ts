/** Recharts chart config colors — literal values per theme (SSR-safe). */

/**
 * Official Bitcoin orange (#F7931A) — single source for BTC charts, meters, donuts.
 * Prefer this over brand gold for any bitcoin / BTC weight visualization.
 * Keep in sync with CSS `--captain-btc` in `app/globals.css`.
 */
export const CAPTAIN_BTC_ORANGE = "#f7931a";

/** HSL form of {@link CAPTAIN_BTC_ORANGE} for CSS color-mix / fill strings. */
export const CAPTAIN_BTC_ORANGE_HSL = "hsl(33 93% 54%)";

/** RGB 0–255 for PDF / non-CSS surfaces — same as CAPTAIN_BTC_ORANGE. */
export const CAPTAIN_BTC_ORANGE_RGB = [247, 147, 26] as const;

export const CHART_CAPTAIN_GOLD = {
  theme: {
    light: "hsl(38 72% 42%)",
    dark: "hsl(43 96% 56%)",
  },
} as const;

/** Bitcoin / BTC series — always brand orange, not captain gold. */
export const CHART_BITCOIN = {
  theme: {
    light: CAPTAIN_BTC_ORANGE,
    dark: CAPTAIN_BTC_ORANGE,
  },
} as const;

/** BLAKE2b XBT sleeve. Navy, apart from Bitcoin orange. */
export const CHART_XBT = {
  theme: {
    light: "#3d4f86",
    dark: "#9aabd4",
  },
} as const;

export const CHART_US_EQUITY = {
  theme: {
    light: "hsl(217 91% 58%)",
    dark: "hsl(217 78% 62%)",
  },
} as const;

export const CHART_EU_EQUITY = {
  theme: {
    light: "hsl(172 55% 42%)",
    dark: "hsl(172 48% 48%)",
  },
} as const;

export const CHART_ETF = {
  theme: {
    light: "hsl(262 55% 58%)",
    dark: "hsl(262 48% 64%)",
  },
} as const;

/**
 * Index-ETF comparison line next to captain gold (Berichte → Index).
 * Checked with the dataviz palette validator: CVD ΔE ≥ 21 against gold in both
 * modes, ≥ 3:1 on the light card and on the night room.
 */
export const CHART_BENCHMARK_INDEX = {
  theme: {
    light: "hsl(212 45% 46%)",
    dark: "hsl(212 72% 60%)",
  },
} as const;

/** Quoted precious metals — muted bronze, not captain gold and not BTC orange. */
export const CHART_PRECIOUS_METALS = {
  theme: {
    light: "hsl(24 22% 42%)",
    dark: "hsl(28 18% 62%)",
  },
} as const;

export const CHART_CASH = {
  theme: {
    light: "hsl(215 16% 52%)",
    dark: "hsl(215 14% 58%)",
  },
} as const;

/**
 * Per-fiat cash slices on Bridge allocation (Categories + Holdings).
 * Light/dark pairs so mode toggle keeps contrast (mode-readiness).
 */
export const CHART_CASH_BY_CURRENCY: Record<
  string,
  { theme: { light: string; dark: string } }
> = {
  EUR: {
    theme: {
      light: "hsl(215 22% 48%)",
      dark: "hsl(215 18% 58%)",
    },
  },
  USD: {
    theme: {
      light: "hsl(145 36% 38%)",
      dark: "hsl(145 32% 48%)",
    },
  },
  CHF: {
    theme: {
      light: "hsl(340 30% 46%)",
      dark: "hsl(340 26% 56%)",
    },
  },
  GBP: {
    theme: {
      light: "hsl(280 30% 46%)",
      dark: "hsl(280 26% 56%)",
    },
  },
  JPY: {
    theme: {
      light: "hsl(28 44% 44%)",
      dark: "hsl(28 40% 54%)",
    },
  },
  CAD: {
    theme: {
      light: "hsl(195 34% 40%)",
      dark: "hsl(195 30% 50%)",
    },
  },
  AUD: {
    theme: {
      light: "hsl(48 50% 40%)",
      dark: "hsl(48 46% 50%)",
    },
  },
};

/** Stable light/dark pair for less-common ISO cash codes. */
export function cashCurrencyChartTheme(code: string): {
  theme: { light: string; dark: string };
} {
  const known = CHART_CASH_BY_CURRENCY[code.toUpperCase()];
  if (known) return known;
  let hash = 0;
  const upper = code.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    hash = (hash * 31 + upper.charCodeAt(i)) >>> 0;
  }
  const hue = hash % 360;
  return {
    theme: {
      light: `hsl(${hue} 30% 42%)`,
      dark: `hsl(${hue} 26% 54%)`,
    },
  };
}

/**
 * Safe CSS custom-property suffix for ChartContainer `--color-*`.
 * Keys like `cash:EUR` break `var(--color-cash:EUR, …)` — colon is invalid.
 */
export function chartColorCssKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, "-");
}

export const CHART_OTHER = {
  theme: {
    light: "hsl(0 0% 45%)",
    dark: "hsl(0 0% 52%)",
  },
} as const;

export const CHART_RSI = {
  theme: {
    light: "hsl(217 91% 58%)",
    dark: "hsl(217 68% 64%)",
  },
} as const;

/**
 * Position-sheet Einstand / avg-cost hairline — steel reference, not P&L.
 * Distinct from gold close; never emerald (that reads as “winning”).
 */
export const CHART_AVG_COST = {
  theme: {
    light: "hsl(210 28% 44%)",
    dark: "hsl(210 22% 64%)",
  },
} as const;

/** 200-day SMA — muted plum, distinct from gold close and steel Einstand. */
export const CHART_SMA_200 = {
  theme: {
    light: "hsl(268 18% 46%)",
    dark: "hsl(268 14% 66%)",
  },
} as const;

export const CHART_RSI_CALM = {
  theme: {
    light: "hsl(217 42% 58%)",
    dark: "hsl(217 38% 62%)",
  },
} as const;

export const CHART_MACD_SIGNAL = {
  theme: {
    light: "hsl(172 55% 42%)",
    dark: "hsl(172 42% 48%)",
  },
} as const;

export const CHART_MACD_SIGNAL_CALM = {
  theme: {
    light: "hsl(172 32% 46%)",
    dark: "hsl(172 28% 50%)",
  },
} as const;

export const CHART_MACD_CALM = {
  theme: {
    light: "hsl(38 52% 44%)",
    dark: "hsl(43 68% 58%)",
  },
} as const;

export const CHART_NET_PNL = {
  theme: {
    light: "hsl(217 91% 58%)",
    dark: "hsl(217 72% 64%)",
  },
} as const;

/**
 * Bridge allocation pie — Klassen keys (equity rolls US/EU listing).
 * Region keys remain for an optional Regionen view / marketing demos.
 */
export const BRIDGE_ALLOCATION_CHART_CONFIG = {
  bitcoin: { label: "Bitcoin BTC", ...CHART_BITCOIN },
  xbt: { label: "Bitcoin XBT", ...CHART_XBT },
  equity: { label: "Equities", ...CHART_US_EQUITY },
  us_equity: { label: "US-listed", ...CHART_US_EQUITY },
  eu_equity: { label: "Europe-listed", ...CHART_EU_EQUITY },
  etf: { label: "ETF", ...CHART_ETF },
  precious_metals: { label: "Precious metals", ...CHART_PRECIOUS_METALS },
  cash: { label: "Cash", ...CHART_CASH },
  other: { label: "Other", ...CHART_OTHER },
} as const;

/** Year-end AUM breakdown series. */
export const AUM_BREAKDOWN_CHART_CONFIG = {
  stocksEur: { label: "Stocks", ...CHART_US_EQUITY },
  btcEur: { label: "BTC", ...CHART_BITCOIN },
  cashEur: { label: "Cash", ...CHART_CASH },
  taxRefundEur: { label: "Tax refund", ...CHART_EU_EQUITY },
} as const;
