/**
 * Quality gate on #31 (S0 residual 2), driven through the real price-service
 * refresh code with an in-memory DB: quotes converted with the static USD/EUR
 * fallback 0.92 (real ≈0.8848) were stored as fresh marks: every US price
 * +3.98%.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: new Map<unknown, Row[]>(),
  cacheWrites: [] as Row[],
  holdingUpdates: [] as Row[],
  cronRows: [] as Row[],
  usdEurQuote: { rate: 0.92, fallback: true },
  fxUsd: { rate: 0.92, source: "fallback" } as { rate: number; source: string },
}));

function queryResult(rows: Row[]) {
  const promise = Promise.resolve(rows);
  const q = {
    // biome-ignore lint/suspicious/noThenProperty: drizzle query builders are thenable
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
    limit: async (n: number) => rows.slice(0, n),
    orderBy: () => q,
  };
  return q;
}

const fakeDb = {
  select: () => ({
    from: (table: unknown) => {
      const rows = state.tables.get(table) ?? [];
      return {
        where: () => queryResult(rows),
        leftJoin: () => ({ where: () => queryResult(rows) }),
      };
    },
  }),
  insert: () => ({
    values: (v: Row) => ({
      onConflictDoUpdate: async () => {
        state.cacheWrites.push(v);
      },
    }),
  }),
  update: () => ({
    set: (v: Row) => ({
      where: async () => {
        state.holdingUpdates.push(v);
      },
    }),
  }),
};

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withOwnerDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withUserDb: (_u: string, fn: (db: unknown) => unknown) => fn(fakeDb),
  withCronTenantDb: (_u: string, fn: (db: unknown) => unknown) => fn(fakeDb),
}));
vi.mock("@/lib/db/asset-class-compat", () => ({
  assetClassForDbWrite: async (_db: unknown, assetClass: string) => assetClass,
}));
vi.mock("@/lib/db/deadlock-retry", () => ({
  withDeadlockRetry: (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/db/cron-queries", () => ({
  listFleetUserIds: async () => [],
  listDistinctFleetSymbols: async () => state.cronRows,
  listFleetPricingHoldingRows: async () => state.cronRows,
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: () => {}, error: () => {}, info: () => {} },
}));
vi.mock("@/lib/captain/pricing/pricing-credentials", () => ({
  resolvePricingCredentials: async () => ({
    polygonApiKey: null,
    finnhubApiKey: null,
    coingeckoApiKey: null,
    alphaVantageApiKey: null,
    eurUsdFallback: 0.92,
  }),
}));
vi.mock("@/lib/captain/pricing/instruments", () => ({
  getUserInstrumentsBySymbols: async () => new Map(),
}));
vi.mock("@/lib/captain/pricing/price-history-service", () => ({
  recordTodayClose: async () => {},
}));
vi.mock("@/lib/captain/fleet/holdings-currency-heal", () => ({
  healHoldingBookCurrenciesInDb: async () => {},
}));
vi.mock("@/lib/captain/fx/fx-service", () => ({
  FX_FALLBACK_SOURCE: "fallback",
  getFxRateQuote: async (from: string) =>
    from === "USD" ? state.fxUsd : { rate: 1, source: "identity" },
  getFxRatesToBase: async () => new Map([["EUR", 1]]),
  refreshFxRates: async () => 0,
}));

/** Real USD→EUR in Quality's run; 0.92 / 0.8848 − 1 = +3.98%. */
const USD_EUR_REAL = 0.8848;
/** Native closes behind Quality's F1 table (AAPL €294.66, SAP.DE €182.78). */
const AAPL_USD = 294.66 / USD_EUR_REAL;
const SAP_EUR = 182.78;

vi.mock("@/lib/captain/pricing/stock-quote-router", () => ({
  fetchUsdEurRateQuote: async () => state.usdEurQuote,
  fetchUsdEurRate: async () => state.usdEurQuote.rate,
  fetchRoutedStockQuoteEur: async (input: {
    symbol: string;
    usdEur: number;
  }) => {
    if (input.symbol === "AAPL") {
      return {
        priceEur: AAPL_USD * input.usdEur,
        priceNative: AAPL_USD,
        nativeCurrency: "USD",
        changePct: 0,
        source: "yfinance_fx",
        resolvedTicker: "AAPL",
      };
    }
    if (input.symbol === "SAP.DE") {
      return {
        priceEur: SAP_EUR,
        priceNative: SAP_EUR,
        nativeCurrency: "EUR",
        changePct: 0,
        source: "yfinance_fx",
        resolvedTicker: "SAP.DE",
      };
    }
    // EQNR.OL keyless: Yahoo NOK has no rate → no quote (legacy row stays).
    return null;
  },
}));

const { refreshAllFleetPrices } = await import(
  "@/lib/captain/pricing/price-service"
);

beforeEach(() => {
  state.tables = new Map();
  state.cacheWrites = [];
  state.holdingUpdates = [];
  state.cronRows = [];
  state.usdEurQuote = { rate: 0.92, fallback: true };
  state.fxUsd = { rate: 0.92, source: "fallback" };
});

async function runCron(symbols: Array<[string, string]>) {
  state.cronRows = symbols.map(([symbol, assetClass]) => ({
    symbol,
    assetClass,
  }));
  await refreshAllFleetPrices({
    shard: 0,
    shards: 1,
    refreshCache: true,
    applyBudgetMs: 60_000,
    cursor: null,
  } as never);
  return state.cacheWrites
    .filter((w) => "symbol" in w)
    .map((w) => ({
      symbol: w.symbol,
      price: Number(w.price),
      source: w.source,
    }));
}

describe("(2) fallback USD/EUR is not real FX", () => {
  it("a US quote converted at the 0.92 fallback is not stored (+3.98%)", async () => {
    const writes = await runCron([["AAPL", "us_equity"]]);
    // Before: AAPL:us_equity = €306.38 (294.66 × 0.92 / 0.8848) as a fresh mark.
    expect(AAPL_USD * 0.92).toBeCloseTo(306.38, 2);
    expect((AAPL_USD * 0.92) / 294.66 - 1).toBeCloseTo(0.0398, 4);
    expect(writes).toEqual([]);
  });

  it("with a real live rate (keyless Yahoo FX) the quote is stored exactly", async () => {
    state.usdEurQuote = { rate: USD_EUR_REAL, fallback: false };
    const writes = await runCron([["AAPL", "us_equity"]]);
    expect(writes).toHaveLength(1);
    expect(writes[0]?.price).toBeCloseTo(294.66, 2);
  });

  it("a fallback live rate is replaced by a real stored fx_rates rate", async () => {
    state.fxUsd = { rate: USD_EUR_REAL, source: "yahoo_fx" };
    const writes = await runCron([["AAPL", "us_equity"]]);
    expect(writes).toHaveLength(1);
    expect(writes[0]?.price).toBeCloseTo(294.66, 2);
  });

  it("EUR listings need no FX and are still stored", async () => {
    const writes = await runCron([
      ["SAP.DE", "eu_equity"],
      ["AAPL", "us_equity"],
    ]);
    expect(writes).toEqual([
      { symbol: "SAP.DE", price: SAP_EUR, source: "yfinance_fx" },
    ]);
  });
});
