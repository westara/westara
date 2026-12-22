/**
 * E1 (S0): eToro coins priced as same-ticker stocks, and real stocks priced as
 * coins. Drives the real price-service refresh + apply code with an in-memory
 * DB and mocked quote providers. Prices are Quality's measured values from
 * 1 Oct 2026 (Yahoo stock quotes, Kraken / CoinGecko coin prices, EUR).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { profiles } from "@/lib/db/auth-schema";
import { accounts, holdings, priceCache } from "@/lib/db/domain-schema";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: new Map<unknown, Row[]>(),
  cacheWrites: [] as Row[],
  holdingUpdates: [] as Row[],
  cronRows: [] as Row[],
  instruments: new Map<string, Row>(),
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
  // Old cron query (symbol + class only); kept so this file also runs on main.
  listDistinctFleetSymbols: async () => {
    const seen = new Map<string, Row>();
    for (const r of state.cronRows) {
      seen.set(`${r.symbol}:${r.assetClass}`, {
        symbol: r.symbol,
        assetClass: r.assetClass,
      });
    }
    return [...seen.values()];
  },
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
  }),
}));
vi.mock("@/lib/captain/pricing/instruments", () => ({
  getUserInstrumentsBySymbols: async (
    _db: unknown,
    _userId: string,
    symbols: string[],
  ) => {
    const out = new Map<string, Row>();
    for (const symbol of symbols) {
      const row = state.instruments.get(symbol);
      if (row) out.set(symbol, row);
    }
    return out;
  },
}));
vi.mock("@/lib/captain/pricing/price-history-service", () => ({
  recordTodayClose: async () => {},
  appendPriceHistoryBarIfAbsent: async () => {},
  appendXbtReferenceSeriesIfAbsent: async () => 0,
  countStoredPriceHistoryDays: async () => 999,
}));
vi.mock("@/lib/captain/fleet/holdings-currency-heal", () => ({
  healHoldingBookCurrenciesInDb: async () => {},
}));

const USD_EUR = 0.8855;
vi.mock("@/lib/captain/fx/fx-service", () => ({
  getFxRateQuote: async (from: string) => ({
    rate: from === "USD" ? 0.8855 : 1,
    source: "ecb",
  }),
  getFxRatesToBase: async () =>
    new Map([
      ["USD", 0.8855],
      ["EUR", 1],
    ]),
  refreshFxRates: async () => {},
  resolveUsdEurRateForMark: async () => 0.8855,
}));

/** Yahoo bare-ticker stock quotes, EUR (REPORT.md E1 tables). */
const STOCK_EUR: Record<string, { price: number; name: string }> = {
  ATOM: { price: 3.86, name: "Atomera Incorporated" },
  TRX: { price: 1.07, name: "TRX Gold Corporation" },
  APT: { price: 4.53, name: "Alpha Pro Tech, Ltd." },
  NEAR: { price: 44.15, name: "iShares Short Duration Bond Active ETF" },
  LTC: { price: 37.96, name: "LTC Properties, Inc." },
  BCH: { price: 35.43, name: "Banco de Chile" },
  LINK: { price: 5.3, name: "Interlink Electronics, Inc." },
};
/** Coin prices, EUR (Kraken / CoinGecko, 1 Oct 2026). */
const COIN_EUR: Record<string, number> = {
  cosmos: 1.558,
  tron: 0.2985,
  aptos: 0.6875,
  near: 4.6333,
  litecoin: 59.33,
  "bitcoin-cash": 271.39,
  chainlink: 12.5545,
};

const stockRouter = vi.hoisted(() => ({
  calls: [] as Array<{ symbol: string; name?: string | null }>,
}));
const coinGecko = vi.hoisted(() => ({ symbols: [] as string[] }));
const xbtLive = vi.hoisted(() => ({
  calls: 0,
  reference: null as { date: string; priceUsd: number } | null,
}));
vi.mock("@/lib/captain/pricing/stock-quote-router", () => ({
  fetchUsdEurRateQuote: async () => ({ rate: 0.8855, fallback: false }),
  fetchUsdEurRate: async () => 0.8855,
  fetchRoutedStockQuoteEur: async (input: {
    symbol: string;
    name?: string | null;
  }) => {
    stockRouter.calls.push({ symbol: input.symbol, name: input.name });
    const q = STOCK_EUR[input.symbol];
    if (!q) return null;
    return {
      priceEur: q.price,
      changePct: 0,
      source: "yahoo",
      displayName: q.name,
      resolvedTicker: input.symbol,
    };
  },
}));
vi.mock("@/lib/captain/pricing/coingecko-client", async () => {
  const ids = await vi.importActual<
    typeof import("@/lib/captain/pricing/coingecko-ids-shared")
  >("@/lib/captain/pricing/coingecko-ids-shared");
  return {
    // Same id resolution as the real client; prices from COIN_EUR.
    fetchCoinGeckoPrices: async (
      symbols: string[],
      _key: unknown,
      bySymbol?: Map<string, string>,
    ) => {
      coinGecko.symbols.push(...symbols);
      const out = new Map<string, { priceEur: number; changePct: null }>();
      for (const symbol of symbols) {
        const id = ids.resolveCoingeckoApiId(symbol, bySymbol);
        const price = id ? COIN_EUR[id] : undefined;
        if (price) out.set(symbol, { priceEur: price, changePct: null });
      }
      return out;
    },
  };
});
vi.mock("@/lib/captain/pricing/xbt-live-client", () => ({
  fetchXbtDailyReference: async () => {
    xbtLive.calls += 1;
    return xbtLive.reference;
  },
  fetchXbtReferenceSnapshot: async () => {
    xbtLive.calls += 1;
    return {
      reference: xbtLive.reference,
      livePrintUsd: null,
      skipReason: xbtLive.reference ? null : "parse",
    };
  },
  fetchXbtDailyReferenceSeries: async () => [],
}));

const { applyCachedPricesInDb, refreshAllFleetPrices } = await import(
  "@/lib/captain/pricing/price-service"
);

const ETORO = {
  accountType: "bank_portfolio",
  accountName: "eToro",
  institutionName: null,
};
const DEPOT = {
  accountType: "bank_portfolio",
  accountName: "Comdirect Depot",
  institutionName: null,
};

beforeEach(() => {
  state.tables = new Map();
  state.cacheWrites = [];
  state.holdingUpdates = [];
  state.cronRows = [];
  state.instruments = new Map();
  stockRouter.calls = [];
  coinGecko.symbols = [];
  xbtLive.calls = 0;
  xbtLive.reference = null;
});

function cronRow(
  symbol: string,
  account: typeof ETORO,
  name: string,
  avgCostUsd: number,
): Row {
  return {
    symbol,
    assetClass: "us_equity",
    name,
    avgCost: String(avgCostUsd),
    currency: "USD",
    ...account,
    pricingTicker: null,
    instrumentName: null,
    instrumentCoingeckoId: null,
  };
}

async function runCron() {
  await refreshAllFleetPrices({
    shard: 0,
    shards: 1,
    refreshCache: true,
    applyBudgetMs: 60_000,
    cursor: null,
  } as never);
  return state.cacheWrites.map((w) => ({
    symbol: w.symbol,
    assetClass: w.assetClass,
    price: Number(w.price),
    source: w.source,
  }));
}

describe("scheduled refresh (cron): eToro coins never get a stock mark", () => {
  it.each([
    ["ATOM", "cosmos", 1.75],
    ["TRX", "tron", 0.337],
    ["APT", "aptos", 0.775],
    ["NEAR", "near", 5.23],
  ])(
    "%s on eToro with stored type Crypto is priced as the coin (%s), not the same-ticker stock",
    async (symbol, coinId, costUsd) => {
      state.cronRows = [
        {
          ...cronRow(symbol, ETORO, `${symbol}/USD`, costUsd),
          etoroInstrumentType: "Crypto",
        },
      ];
      const writes = await runCron();
      const forSymbol = writes.filter((w) => w.symbol === symbol);
      // Before the fix: `${symbol}:us_equity` = stock price (2.5×–9.5× the coin).
      expect(forSymbol).not.toContainEqual(
        expect.objectContaining({ price: STOCK_EUR[symbol]?.price }),
      );
      expect(forSymbol).toEqual([
        {
          symbol,
          assetClass: "bitcoin",
          price: COIN_EUR[coinId],
          // Provenance tag = allowlist id (S0 shared-price fix).
          source: `coingecko:${coinId}`,
        },
      ]);
      expect(stockRouter.calls.map((c) => c.symbol)).not.toContain(symbol);
    },
  );

  it.each([
    ["LTC", "LTC Properties, Inc.", 42.87],
    ["BCH", "Banco de Chile", 40.01],
    ["LINK", "Interlink Electronics, Inc.", 5.98],
  ])(
    "stock %s on a depot stays on the stock path (key-only shared fetch)",
    async (symbol, name, costUsd) => {
      state.cronRows = [cronRow(symbol, DEPOT, name, costUsd)];
      const writes = await runCron();
      // Before the fix: `${symbol}:us_equity` = coin price, source coingecko.
      expect(writes).toEqual([
        {
          symbol,
          assetClass: "us_equity",
          price: STOCK_EUR[symbol]?.price,
          source: "yahoo",
        },
      ]);
      // S0: a shared fetch depends on the key only. A household's free-text
      // name must not decide (or veto) what goes into the shared row.
      expect(name).toBeTruthy();
      expect(stockRouter.calls).toContainEqual({ symbol, name: null });
    },
  );

  it("a stock ATOM on a connected account is priced as a stock", async () => {
    state.cronRows = [
      {
        ...cronRow("ATOM", ETORO, "Atomera Incorporated", 4.36),
        etoroConnected: true,
        // ISIN is the stock identity. The ticker alone is the coin.
        instrumentIsin: "US03615P1021",
      },
    ];
    const writes = await runCron();
    expect(writes).toEqual([
      {
        symbol: "ATOM",
        assetClass: "us_equity",
        price: STOCK_EUR.ATOM?.price,
        source: "yahoo",
      },
    ]);
    expect(stockRouter.calls.map((c) => c.symbol)).toContain("ATOM");
  });

  it("prices a BTCB2 holding from the xbt.live daily reference", async () => {
    state.cronRows = [
      {
        symbol: "BTCB2",
        assetClass: "bitcoin",
        name: "XBT*",
        avgCost: "1",
        currency: "EUR",
        accountType: "btc_wallet",
        accountName: "BLAKE2b",
        institutionName: null,
        pricingTicker: "BTCB2",
        instrumentName: null,
        instrumentCoingeckoId: null,
      },
    ];
    xbtLive.reference = { date: "2026-10-28", priceUsd: 100 };
    const writes = await runCron();
    expect(writes).toEqual([
      {
        symbol: "BTCB2",
        assetClass: "bitcoin",
        price: 88.55,
        source: "xbt.live",
      },
    ]);
    expect(xbtLive.calls).toBe(1);
    expect(coinGecko.symbols).not.toContain("BTCB2");
    expect(stockRouter.calls.map((c) => c.symbol)).not.toContain("BTCB2");
  });

  it("a coin holder and a shareholder of the same ticker get separate marks", async () => {
    state.cronRows = [
      {
        ...cronRow("ATOM", ETORO, "ATOM/USD", 1.75),
        etoroInstrumentType: "Crypto",
      },
      cronRow("ATOM", DEPOT, "Atomera Incorporated", 4.36),
    ];
    const writes = await runCron();
    expect(writes).toHaveLength(2);
    expect(writes).toContainEqual({
      symbol: "ATOM",
      assetClass: "us_equity",
      price: 3.86,
      source: "yahoo",
    });
    expect(writes).toContainEqual({
      symbol: "ATOM",
      assetClass: "bitcoin",
      price: 1.558,
      source: "coingecko:cosmos",
    });
  });
});

type HoldingFixture = {
  id: string;
  accountId: string;
  symbol: string;
  qty: number;
  avgCostUsd: number;
  lastNativeUsd: number;
};

function seedApply(input: {
  holdings: HoldingFixture[];
  cache: Array<{
    symbol: string;
    assetClass: string;
    price: number;
    source: string;
  }>;
}) {
  state.tables.set(profiles, [{ baseCurrency: "EUR" }]);
  state.tables.set(accounts, [
    {
      id: "acc-etoro",
      accountType: "bank_portfolio",
      name: "eToro",
      institutionName: null,
    },
    {
      id: "acc-depot",
      accountType: "bank_portfolio",
      name: "Comdirect Depot",
      institutionName: null,
    },
    {
      id: "acc-wallet",
      accountType: "btc_exchange",
      name: "eToro · ATOM",
      institutionName: "eToro",
    },
  ]);
  state.tables.set(
    holdings,
    input.holdings.map((h) => ({
      id: h.id,
      userId: "u1",
      accountId: h.accountId,
      symbol: h.symbol,
      name: h.symbol,
      assetClass: "us_equity",
      currency: "USD",
      quantity: String(h.qty),
      avgCost: String(h.avgCostUsd),
      costBasisBase: String(h.qty * h.avgCostUsd * USD_EUR),
      lastPriceNative: String(h.lastNativeUsd),
      lastPrice: String(h.lastNativeUsd * USD_EUR),
      marketValue: String(h.qty * h.lastNativeUsd * USD_EUR),
      priceUpdatedAt: new Date("2026-09-30T08:00:00Z"),
    })),
  );
  state.tables.set(
    priceCache,
    input.cache.map((c) => ({
      ...c,
      price: String(c.price),
      currency: "EUR",
      fetchedAt: new Date(),
    })),
  );
}

async function applyOne(
  h: HoldingFixture,
  cache: Parameters<typeof seedApply>[0]["cache"],
) {
  seedApply({ holdings: [h], cache });
  await applyCachedPricesInDb(fakeDb as never, "u1");
  expect(state.holdingUpdates).toHaveLength(1);
  const u = state.holdingUpdates[0] as Row;
  return {
    marketValueEur: Number(u.marketValue),
    lastPriceNative: Number(u.lastPriceNative),
    stampedNow: "priceUpdatedAt" in u,
  };
}

describe("apply: guard between coin and stock marks", () => {
  it.each([
    ["ATOM", 1000, 1.75, 1.7],
    ["TRX", 10_000, 0.337, 0.34],
    ["APT", 1000, 0.775, 0.78],
    ["NEAR", 1000, 5.23, 5.2],
  ])(
    "eToro %s with a stored CoinGecko id never takes the stock row from the shared cache",
    async (symbol, qty, cost, lastNative) => {
      const stock = STOCK_EUR[symbol]?.price ?? 0;
      const coinIds: Record<string, string> = {
        ATOM: "cosmos",
        TRX: "tron",
        APT: "aptos",
        NEAR: "near",
      };
      state.instruments.set(symbol, {
        symbol,
        assetClass: "us_equity",
        coingeckoId: coinIds[symbol],
        pricingTicker: symbol,
        isin: null,
      });
      const h = {
        id: "h1",
        accountId: "acc-etoro",
        symbol,
        qty,
        avgCostUsd: cost,
        lastNativeUsd: lastNative,
      };
      const out = await applyOne(h, [
        { symbol, assetClass: "us_equity", price: stock, source: "yahoo" },
      ]);
      // Before: qty × stock price (e.g. 10,000 TRX → €10,700 instead of ≈€3,000).
      expect(out.marketValueEur).not.toBeCloseTo(qty * stock, 0);
      // No coin mark yet → keeps the last eToro value.
      expect(out.lastPriceNative).toBeCloseTo(lastNative, 6);
      expect(out.marketValueEur).toBeCloseTo(qty * lastNative * USD_EUR, 2);
    },
  );

  it("eToro Money wallet ATOM (btc_exchange) takes the Cosmos mark", async () => {
    const h = {
      id: "h1",
      accountId: "acc-wallet",
      symbol: "ATOM",
      qty: 1000,
      avgCostUsd: 1.75,
      lastNativeUsd: 1.7,
    };
    const out = await applyOne(h, [
      { symbol: "ATOM", assetClass: "us_equity", price: 3.86, source: "yahoo" },
      {
        symbol: "ATOM",
        assetClass: "bitcoin",
        price: 1.558,
        source: "coingecko:cosmos",
      },
    ]);
    expect(out.marketValueEur).toBeCloseTo(1558, 2);
    expect(out.stampedNow).toBe(true);
  });

  it("an eToro coin with no verified CoinGecko id (MKR) keeps its value and is not stamped live", async () => {
    const h = {
      id: "h1",
      accountId: "acc-etoro",
      symbol: "MKR",
      qty: 2,
      avgCostUsd: 1800,
      lastNativeUsd: 1790,
    };
    const out = await applyOne(h, [
      { symbol: "MKR", assetClass: "us_equity", price: 2.1, source: "yahoo" },
    ]);
    expect(out.lastPriceNative).toBeCloseTo(1790, 6);
    expect(out.stampedNow).toBe(false);
  });

  it.each([
    ["LTC", 100, 42.87, 59.33],
    ["BCH", 100, 40.01, 271.39],
    ["LINK", 1000, 5.98, 12.5545],
  ])(
    "stock %s ignores an old coin price left under its stock key",
    async (symbol, qty, cost, coin) => {
      const h = {
        id: "h1",
        accountId: "acc-depot",
        symbol,
        qty,
        avgCostUsd: cost,
        lastNativeUsd: cost,
      };
      const out = await applyOne(h, [
        { symbol, assetClass: "us_equity", price: coin, source: "coingecko" },
      ]);
      // Before: qty × coin price (100 BCH shares → €27,139 instead of €3,543).
      expect(out.marketValueEur).not.toBeCloseTo(qty * coin, 0);
      expect(out.marketValueEur).toBeCloseTo(qty * cost * USD_EUR, 2);
    },
  );

  it("stock BCH takes its stock row even when a coin row exists for the ticker", async () => {
    const h = {
      id: "h1",
      accountId: "acc-depot",
      symbol: "BCH",
      qty: 100,
      avgCostUsd: 40.01,
      lastNativeUsd: 40.01,
    };
    const out = await applyOne(h, [
      { symbol: "BCH", assetClass: "us_equity", price: 35.43, source: "yahoo" },
      {
        symbol: "BCH",
        assetClass: "bitcoin",
        price: 271.39,
        source: "coingecko:bitcoin-cash",
      },
    ]);
    expect(out.marketValueEur).toBeCloseTo(3543, 2);
  });
});
