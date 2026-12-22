/**
 * S0: price_cache / price_history rows are shared across all households. A
 * household's free-text CoinGecko id or listing ticker must never decide what
 * goes into a shared row. Drives the real price-service (cron + manual
 * refresh + apply) with an in-memory DB and mocked vendors, for two
 * households in BOTH orders, for coins and for tickers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { profiles } from "@/lib/db/auth-schema";
import { accounts, holdings, priceCache } from "@/lib/db/domain-schema";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  currentUser: null as string | null,
  holdings: [] as Row[],
  accounts: [] as Row[],
  cache: [] as Row[],
  instruments: new Map<string, Map<string, Row>>(),
  users: [] as string[],
  cacheWrites: [] as Row[],
  holdingUpdates: [] as Row[],
  historyWrites: [] as Row[],
  coinOverride: new Map<string, number | undefined>(),
  stockOverride: new Map<string, number | undefined>(),
  coinCalls: [] as string[][],
  stockCalls: [] as Array<{
    symbol: string;
    pricingTicker: unknown;
    name: unknown;
    wkn?: unknown;
    isin?: unknown;
    sharedKey?: unknown;
  }>,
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

function rowsFor(table: unknown): Row[] {
  if (table === holdings) {
    return state.holdings.filter(
      (h) => state.currentUser == null || h.userId === state.currentUser,
    );
  }
  if (table === accounts) return state.accounts;
  if (table === priceCache) return state.cache;
  if (table === profiles) return [{ baseCurrency: "EUR" }];
  return [];
}

function upsertCache(v: Row) {
  state.cacheWrites.push(v);
  const i = state.cache.findIndex(
    (r) => r.symbol === v.symbol && r.assetClass === v.assetClass,
  );
  if (i >= 0) state.cache[i] = { ...state.cache[i], ...v };
  else state.cache.push(v);
}

const fakeDb = {
  select: () => ({
    from: (table: unknown) => ({
      where: () => queryResult(rowsFor(table)),
      orderBy: () => queryResult(rowsFor(table)),
      leftJoin: () => ({
        where: () =>
          queryResult(
            rowsFor(table).map((h) => {
              const acc = state.accounts.find((a) => a.id === h.accountId);
              return {
                ...h,
                accountType: acc?.accountType ?? null,
                accountName: acc?.name ?? null,
                institutionName: acc?.institutionName ?? null,
              };
            }),
          ),
      }),
    }),
  }),
  insert: (table: unknown) => ({
    values: (v: Row) => ({
      onConflictDoUpdate: async () => {
        if (table === priceCache) upsertCache(v);
      },
    }),
  }),
  update: () => ({
    set: (v: Row) => ({
      where: async () => {
        state.holdingUpdates.push({ ...v, userId: state.currentUser });
      },
    }),
  }),
};

function asUser<T>(userId: string, fn: (db: unknown) => T): T {
  const prev = state.currentUser;
  state.currentUser = userId;
  try {
    const out = fn(fakeDb);
    if (out instanceof Promise) {
      return out.finally(() => {
        state.currentUser = prev;
      }) as T;
    }
    state.currentUser = prev;
    return out;
  } catch (e) {
    state.currentUser = prev;
    throw e;
  }
}

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withOwnerDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withUserDb: (u: string, fn: (db: unknown) => unknown) => asUser(u, fn),
  withCronTenantDb: (u: string, fn: (db: unknown) => unknown) => asUser(u, fn),
}));
vi.mock("@/lib/db/asset-class-compat", () => ({
  assetClassForDbWrite: async (_db: unknown, assetClass: string) => assetClass,
}));
vi.mock("@/lib/db/deadlock-retry", () => ({
  withDeadlockRetry: (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/db/cron-queries", () => ({
  listFleetUserIds: async () => state.users,
  listDistinctFleetSymbols: async () => [],
  listFleetPricingHoldingRows: async () =>
    state.holdings.map((h) => {
      const acc = state.accounts.find((a) => a.id === h.accountId);
      const inst = state.instruments
        .get(String(h.userId))
        ?.get(String(h.symbol));
      return {
        userId: h.userId,
        symbol: h.symbol,
        assetClass: h.assetClass,
        name: h.name,
        avgCost: h.avgCost,
        currency: h.currency,
        accountType: acc?.accountType ?? null,
        accountName: acc?.name ?? null,
        institutionName: acc?.institutionName ?? null,
        pricingTicker: inst?.pricingTicker ?? null,
        instrumentName: inst?.name ?? null,
        instrumentCoingeckoId: inst?.coingeckoId ?? null,
        instrumentIsin: inst?.isin ?? null,
        etoroInstrumentType: inst?.etoroInstrumentType ?? null,
      };
    }),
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
    userId: string,
    symbols: string[],
  ) => {
    const mine = state.instruments.get(userId) ?? new Map<string, Row>();
    return new Map(
      [...mine.entries()].filter(([symbol]) => symbols.includes(symbol)),
    );
  },
}));
vi.mock("@/lib/captain/pricing/price-history-service", () => ({
  recordTodayClose: async (instrument: Row, close: number) => {
    state.historyWrites.push({ ...instrument, close });
  },
}));
vi.mock("@/lib/captain/pricing/price-cache-admin", async () => {
  const route = await vi.importActual<
    typeof import("@/lib/captain/pricing/crypto-pricing-route-shared")
  >("@/lib/captain/pricing/crypto-pricing-route-shared");
  return {
    // Mirrors the real query: coin class + CoinGecko source + purge rule.
    purgeUnverifiedSharedCoinCacheRows: async () => {
      const before = state.cache.length;
      state.cache = state.cache.filter(
        (r) =>
          !(
            r.assetClass === "bitcoin" &&
            route.shouldPurgeSharedCoinRow({
              symbol: String(r.symbol),
              source: String(r.source),
            })
          ),
      );
      return before - state.cache.length;
    },
  };
});
vi.mock("@/lib/captain/fleet/holdings-currency-heal", () => ({
  healHoldingBookCurrenciesInDb: async () => {},
}));
vi.mock("@/lib/captain/fx/fx-service", () => ({
  getFxRateQuote: async () => ({ rate: 1, source: "ecb" }),
  getFxRatesToBase: async () => new Map([["EUR", 1]]),
  refreshFxRates: async () => {},
}));

/** EUR prices by CoinGecko id. */
const COIN_EUR: Record<string, number> = {
  ethereum: 2_480,
  bitcoin: 60_500,
  pepe: 0.0000081,
  "scam-coin": 999_999,
};
/** EUR prices by listing ticker (the vendor ticker actually fetched). */
const STOCK_EUR: Record<string, number> = {
  AAPL: 205,
  TSLA: 390,
  SAP: 230,
};

/** S0 trust cutoff (2f2303c5 READY 18:59:09Z + margin), mirrors SHARED_PRICE_TRUSTED_SINCE_MS. */
const FIX_DEPLOYED_AT = Date.parse("2026-10-02T19:05:00Z");
/** Test clock: Monday after the deploy, US market hours. */
const TEST_NOW = Date.parse("2026-10-05T14:00:00Z");
const MIN = 60_000;

vi.mock("@/lib/captain/pricing/stock-quote-router", () => ({
  fetchUsdEurRateQuote: async () => ({ rate: 0.8855, fallback: false }),
  fetchUsdEurRate: async () => 0.8855,
  fetchRoutedStockQuoteEur: async (input: {
    symbol: string;
    pricingTicker?: string | null;
    name?: string | null;
    wkn?: string | null;
    isin?: string | null;
    sharedKey?: boolean;
  }) => {
    state.stockCalls.push({
      symbol: input.symbol,
      pricingTicker: input.pricingTicker,
      name: input.name,
      wkn: input.wkn,
      isin: input.isin,
      sharedKey: input.sharedKey,
    });
    // Like the real router: an explicit pricing ticker wins over the symbol.
    const ticker = (input.pricingTicker || input.symbol).toUpperCase();
    const price = state.stockOverride.has(ticker)
      ? state.stockOverride.get(ticker)
      : STOCK_EUR[ticker];
    if (price === undefined) return null;
    return {
      priceEur: price,
      changePct: 0,
      source: "yfinance_fx",
      nativeCurrency: "EUR",
      resolvedTicker: ticker,
    };
  },
}));
vi.mock("@/lib/captain/pricing/coingecko-client", async () => {
  const ids = await vi.importActual<
    typeof import("@/lib/captain/pricing/coingecko-ids-shared")
  >("@/lib/captain/pricing/coingecko-ids-shared");
  return {
    fetchCoinGeckoPrices: async (
      symbols: string[],
      _key: unknown,
      bySymbol?: Map<string, string>,
    ) => {
      state.coinCalls.push(
        symbols.map((s) => ids.resolveCoingeckoApiId(s, bySymbol) ?? "?"),
      );
      const out = new Map<string, { priceEur: number; changePct: number }>();
      for (const symbol of symbols) {
        const id = ids.resolveCoingeckoApiId(symbol, bySymbol);
        if (!id) continue;
        const price = state.coinOverride.has(id)
          ? state.coinOverride.get(id)
          : COIN_EUR[id];
        if (price === undefined) continue;
        out.set(symbol, { priceEur: price as number, changePct: 1 });
      }
      return out;
    },
  };
});

const { refreshAllFleetPrices, refreshFleetPrices } = await import(
  "@/lib/captain/pricing/price-service"
);

const WALLET = {
  id: "acc-wallet",
  accountType: "btc_wallet",
  name: "Ledger",
  institutionName: null,
};
const DEPOT = {
  id: "acc-depot",
  accountType: "bank_portfolio",
  name: "Comdirect Depot",
  institutionName: null,
};

beforeEach(() => {
  // Fake only Date (timers stay real): row ages are relative to the deploy.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TEST_NOW);
  state.currentUser = null;
  state.holdings = [];
  state.accounts = [WALLET, DEPOT];
  state.cache = [];
  state.instruments = new Map();
  state.users = [];
  state.cacheWrites = [];
  state.holdingUpdates = [];
  state.historyWrites = [];
  state.coinOverride = new Map();
  state.stockOverride = new Map();
  state.coinCalls = [];
  state.stockCalls = [];
});

afterEach(() => {
  vi.useRealTimers();
});

function holding(input: {
  userId: string;
  symbol: string;
  assetClass: string;
  accountId: string;
  qty: number;
  last: number;
}): Row {
  return {
    id: `${input.userId}-${input.symbol}`,
    userId: input.userId,
    accountId: input.accountId,
    symbol: input.symbol,
    name: input.symbol,
    assetClass: input.assetClass,
    currency: "EUR",
    quantity: String(input.qty),
    avgCost: String(input.last),
    costBasisBase: String(input.qty * input.last),
    lastPriceNative: String(input.last),
    lastPrice: String(input.last),
    marketValue: String(input.qty * input.last),
    priceUpdatedAt: new Date("2026-10-01T08:00:00Z"),
  };
}

function setInstrument(userId: string, symbol: string, inst: Row) {
  const mine = state.instruments.get(userId) ?? new Map<string, Row>();
  mine.set(symbol, { symbol, ...inst });
  state.instruments.set(userId, mine);
}

async function runCron() {
  return refreshAllFleetPrices({
    shard: 0,
    shards: 1,
    refreshCache: true,
    applyBudgetMs: 60_000,
    cursor: null,
  } as never);
}

function cacheRow(symbol: string, assetClass: string) {
  return state.cache.find(
    (r) => r.symbol === symbol && r.assetClass === assetClass,
  );
}

function lastPriceOf(userId: string) {
  const u = [...state.holdingUpdates]
    .reverse()
    .find((h) => h.userId === userId);
  return u ? Number(u.lastPriceNative) : null;
}

const ORDERS = [
  ["A (poisoner) first", ["u-a", "u-b"]],
  ["B (honest) first", ["u-b", "u-a"]],
] as const;

describe("coins: a household CoinGecko id never decides the shared row", () => {
  function seedEth(order: readonly string[]) {
    // Both hold ETH. A saved its ETH instrument with CoinGecko id "bitcoin".
    // A's book is near Bitcoin's price (else A's own 10× apply guard would
    // reject A's household quote; that guard is per holding, unchanged).
    const a = holding({
      userId: "u-a",
      symbol: "ETH",
      assetClass: "bitcoin",
      accountId: WALLET.id,
      qty: 1,
      last: 59_000,
    });
    const b = holding({
      userId: "u-b",
      symbol: "ETH",
      assetClass: "bitcoin",
      accountId: WALLET.id,
      qty: 2,
      last: 2_400,
    });
    state.holdings = order[0] === "u-a" ? [a, b] : [b, a];
    state.users = [...order];
    setInstrument("u-a", "ETH", {
      assetClass: "bitcoin",
      pricingTicker: "ETH",
      coingeckoId: "bitcoin",
    });
  }

  it.each(ORDERS)(
    "cron, %s: ETH:bitcoin = Ethereum, tagged",
    async (_l, order) => {
      seedEth(order);
      await runCron();
      const writes = state.cacheWrites.filter((w) => w.symbol === "ETH");
      expect(writes).toHaveLength(1);
      expect(writes[0]).toMatchObject({
        symbol: "ETH",
        assetClass: "bitcoin",
        price: "2480.000000",
        source: "coingecko:ethereum",
      });
      // B (honest) sees Ethereum. A's own id only prices A's own holding.
      expect(lastPriceOf("u-b")).toBe(2_480);
      expect(lastPriceOf("u-a")).toBe(60_500);
      // Shared history only from the shared row, never A's household quote.
      expect(state.historyWrites).toEqual([
        {
          symbol: "ETH",
          assetClass: "bitcoin",
          pricingTicker: null,
          close: 2_480,
        },
      ]);
    },
  );

  it.each(ORDERS)("manual refresh by each user, %s", async (_l, order) => {
    seedEth(order);
    for (const userId of order) await refreshFleetPrices(userId);
    for (const w of state.cacheWrites) {
      expect(w).toMatchObject({
        price: "2480.000000",
        source: "coingecko:ethereum",
      });
    }
    expect(cacheRow("ETH", "bitcoin")?.price).toBe("2480.000000");
    expect(lastPriceOf("u-b")).toBe(2_480);
    expect(lastPriceOf("u-a")).toBe(60_500);
    expect(
      state.historyWrites.every((h) => h.close === 2_480 && h.symbol === "ETH"),
    ).toBe(true);
  });

  it.each(ORDERS)(
    "a coin not on the allowlist (each household its own id), %s: no shared write",
    async (_l, order) => {
      for (const [userId, id, last] of [
        ["u-a", "scam-coin", 900_000],
        ["u-b", "pepe", 0.000008],
      ] as const) {
        state.holdings.push(
          holding({
            userId,
            symbol: "PEPE",
            assetClass: "bitcoin",
            accountId: WALLET.id,
            qty: 1_000_000,
            last,
          }),
        );
        setInstrument(userId, "PEPE", {
          assetClass: "bitcoin",
          pricingTicker: "PEPE",
          coingeckoId: id,
        });
      }
      if (order[0] === "u-b") state.holdings.reverse();
      state.users = [...order];
      await runCron();
      expect(state.cacheWrites).toEqual([]);
      expect(state.historyWrites).toEqual([]);
      expect(lastPriceOf("u-a")).toBe(999_999);
      expect(lastPriceOf("u-b")).toBeCloseTo(0.0000081, 6);
    },
  );
});

describe("tickers: a household listing never decides the shared book row", () => {
  function seedAapl(order: readonly string[]) {
    // Both hold book symbol AAPL. A set the listing TSLA.
    const a = holding({
      userId: "u-a",
      symbol: "AAPL",
      assetClass: "us_equity",
      accountId: DEPOT.id,
      qty: 10,
      last: 200,
    });
    const b = holding({
      userId: "u-b",
      symbol: "AAPL",
      assetClass: "us_equity",
      accountId: DEPOT.id,
      qty: 10,
      last: 200,
    });
    state.holdings = order[0] === "u-a" ? [a, b] : [b, a];
    state.users = [...order];
    setInstrument("u-a", "AAPL", {
      assetClass: "us_equity",
      pricingTicker: "TSLA",
      name: "Tesla",
    });
  }

  it.each(ORDERS)(
    "cron, %s: AAPL row = AAPL, TSLA row = TSLA",
    async (_l, order) => {
      seedAapl(order);
      await runCron();
      expect(cacheRow("AAPL", "us_equity")?.price).toBe("205.000000");
      expect(cacheRow("TSLA", "us_equity")?.price).toBe("390.000000");
      expect(
        state.cacheWrites
          .filter((w) => w.symbol === "AAPL")
          .map((w) => w.price),
      ).toEqual(["205.000000"]);
      // No household name in a shared fetch; key-derived candidates.
      expect(state.stockCalls.every((c) => c.name === null)).toBe(true);
      expect(state.stockCalls.every((c) => c.sharedKey === true)).toBe(true);
      expect(lastPriceOf("u-b")).toBe(205);
      expect(lastPriceOf("u-a")).toBe(390);
      // History: each close under the key of the row it came from.
      expect(state.historyWrites).toContainEqual({
        symbol: "AAPL",
        assetClass: "us_equity",
        pricingTicker: null,
        close: 205,
      });
      expect(state.historyWrites).toContainEqual({
        symbol: "AAPL",
        assetClass: "us_equity",
        pricingTicker: "TSLA",
        close: 390,
      });
    },
  );

  it.each(ORDERS)("manual refresh by each user, %s", async (_l, order) => {
    seedAapl(order);
    for (const userId of order) await refreshFleetPrices(userId);
    expect(
      state.cacheWrites.filter((w) => w.symbol === "AAPL").map((w) => w.price),
    ).toEqual(["205.000000"]);
    expect(cacheRow("TSLA", "us_equity")?.price).toBe("390.000000");
    expect(lastPriceOf("u-b")).toBe(205);
    expect(lastPriceOf("u-a")).toBe(390);
  });

  it("a listing whose row is missing never reads (or splices onto) the book row", async () => {
    seedAapl(["u-a", "u-b"]);
    state.stockOverride.set("TSLA", undefined);
    await runCron();
    expect(cacheRow("TSLA", "us_equity")).toBeUndefined();
    // A keeps its last value; no AAPL close is written under TSLA.
    expect(lastPriceOf("u-a")).toBe(200);
    expect(
      state.historyWrites.filter((h) => h.pricingTicker === "TSLA"),
    ).toEqual([]);
  });
});

describe("a missing price is never written as 0", () => {
  it.each([0, -5, Number.NaN])(
    "coin quote %s → no shared write",
    async (bad) => {
      state.holdings = [
        holding({
          userId: "u-b",
          symbol: "ETH",
          assetClass: "bitcoin",
          accountId: WALLET.id,
          qty: 2,
          last: 2_400,
        }),
      ];
      state.users = ["u-b"];
      state.coinOverride.set("ethereum", bad);
      await runCron();
      expect(state.cacheWrites).toEqual([]);
      expect(state.historyWrites).toEqual([]);
      expect(lastPriceOf("u-b")).toBe(2_400);
    },
  );

  it.each([0, -1, Number.NaN])(
    "stock quote %s → no shared write",
    async (bad) => {
      state.holdings = [
        holding({
          userId: "u-b",
          symbol: "AAPL",
          assetClass: "us_equity",
          accountId: DEPOT.id,
          qty: 10,
          last: 200,
        }),
      ];
      state.users = ["u-b"];
      state.stockOverride.set("AAPL", bad);
      await runCron();
      expect(state.cacheWrites).toEqual([]);
      expect(lastPriceOf("u-b")).toBe(200);
    },
  );
});

describe("plausibility guard and self-heal on the next cron", () => {
  function ethHolder() {
    state.holdings = [
      holding({
        userId: "u-b",
        symbol: "ETH",
        assetClass: "bitcoin",
        accountId: WALLET.id,
        qty: 2,
        last: 2_400,
      }),
    ];
    state.users = ["u-b"];
  }

  it("rejects a bogus jump against the last good (tagged) value", async () => {
    ethHolder();
    state.cache = [
      {
        symbol: "ETH",
        assetClass: "bitcoin",
        price: "2480.000000",
        currency: "EUR",
        source: "coingecko:ethereum",
        // Stale for the TTL (refetch), still a 72 h reference.
        fetchedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      },
    ];
    state.coinOverride.set("ethereum", 60_500);
    await runCron();
    expect(state.cacheWrites).toEqual([]);
    expect(cacheRow("ETH", "bitcoin")?.price).toBe("2480.000000");
  });

  it("overwrites a poisoned untagged row even while it is fresh", async () => {
    ethHolder();
    state.cache = [
      {
        symbol: "ETH",
        assetClass: "bitcoin",
        price: "60500.000000",
        currency: "EUR",
        source: "coingecko",
        fetchedAt: new Date(),
      },
    ];
    await runCron();
    expect(cacheRow("ETH", "bitcoin")).toMatchObject({
      price: "2480.000000",
      source: "coingecko:ethereum",
    });
    expect(lastPriceOf("u-b")).toBe(2_480);
  });

  it("apply ignores a poisoned untagged row when the refetch fails", async () => {
    ethHolder();
    state.cache = [
      {
        symbol: "ETH",
        assetClass: "bitcoin",
        price: "60500.000000",
        currency: "EUR",
        source: "coingecko",
        fetchedAt: new Date(),
      },
    ];
    state.coinOverride.set("ethereum", undefined);
    await runCron();
    expect(lastPriceOf("u-b")).toBe(2_400);
    expect(state.historyWrites).toEqual([]);
  });

  it("purges shared coin rows no allowlist id backs", async () => {
    ethHolder();
    state.cache = [
      {
        symbol: "PEPE",
        assetClass: "bitcoin",
        price: "999999",
        currency: "EUR",
        source: "coingecko",
        fetchedAt: new Date(),
      },
      {
        symbol: "PEPE",
        assetClass: "us_equity",
        price: "1",
        currency: "EUR",
        source: "yfinance_fx",
        fetchedAt: new Date(),
      },
    ];
    await runCron();
    expect(cacheRow("PEPE", "bitcoin")).toBeUndefined();
    expect(cacheRow("PEPE", "us_equity")).toBeDefined();
  });
});

describe("F1: a stock row poisoned before the fix never holds the correct quote", () => {
  function aaplHolderStampedWithPoison() {
    // B holds AAPL; before the fix the shared AAPL row (and B's stamp) took
    // another listing's price, 900 (> 3× AAPL's 205).
    const b = holding({
      userId: "u-b",
      symbol: "AAPL",
      assetClass: "us_equity",
      accountId: DEPOT.id,
      qty: 10,
      last: 900,
    });
    b.avgCost = "200";
    state.holdings = [b];
    state.users = ["u-b"];
  }
  function poisonedAaplRow(fetchedAt: number) {
    state.cache = [
      {
        symbol: "AAPL",
        assetClass: "us_equity",
        price: "900.000000",
        currency: "EUR",
        source: "yfinance_fx",
        fetchedAt: new Date(fetchedAt),
      },
    ];
  }
  function lastUpdateOf(userId: string) {
    return [...state.holdingUpdates].reverse().find((h) => h.userId === userId);
  }

  it("poisoned pre-cutoff row + correct quote → quote accepted, holder re-marked", async () => {
    aaplHolderStampedWithPoison();
    poisonedAaplRow(FIX_DEPLOYED_AT - MIN);
    await runCron();
    expect(cacheRow("AAPL", "us_equity")?.price).toBe("205.000000");
    expect(lastPriceOf("u-b")).toBe(205);
    expect(state.historyWrites).toEqual([
      {
        symbol: "AAPL",
        assetClass: "us_equity",
        pricingTicker: null,
        close: 205,
      },
    ]);
  });

  it("the same > 3× row written after the cutoff is a reference (guard holds)", async () => {
    aaplHolderStampedWithPoison();
    poisonedAaplRow(TEST_NOW - 2 * 60 * MIN);
    await runCron();
    expect(state.cacheWrites).toEqual([]);
    expect(cacheRow("AAPL", "us_equity")?.price).toBe("900.000000");
  });

  it("refetch missing: apply never serves the pre-cutoff row as live, no history", async () => {
    aaplHolderStampedWithPoison();
    poisonedAaplRow(FIX_DEPLOYED_AT - MIN);
    state.stockOverride.set("AAPL", undefined);
    await runCron();
    expect(state.cacheWrites).toEqual([]);
    const update = lastUpdateOf("u-b");
    // Last value kept, timestamp NOT bumped (holding shows feed attention).
    expect(Number(update?.lastPriceNative)).toBe(900);
    expect(update).not.toHaveProperty("priceUpdatedAt");
    expect(state.historyWrites).toEqual([]);
  });

  it("history is not written from a stale (> 30 min) shared row", async () => {
    aaplHolderStampedWithPoison();
    state.holdings[0].lastPriceNative = "205";
    state.holdings[0].lastPrice = "205";
    state.cache = [
      {
        symbol: "AAPL",
        assetClass: "us_equity",
        price: "205.000000",
        currency: "EUR",
        source: "yfinance_fx",
        fetchedAt: new Date(TEST_NOW - 45 * MIN),
      },
    ];
    state.stockOverride.set("AAPL", undefined);
    await runCron();
    expect(state.cacheWrites).toEqual([]);
    expect(lastPriceOf("u-b")).toBe(205);
    expect(state.historyWrites).toEqual([]);
    // F-NEW-1: an hours-old row is not a live mark → timestamp kept.
    expect(lastUpdateOf("u-b")).not.toHaveProperty("priceUpdatedAt");
  });
});

describe("F2: the shared stock fetch is a function of the key alone", () => {
  it.each(ORDERS)(
    "book SAP holder + a household whose listing is SAP, %s: same fetch",
    async (_l, order) => {
      const a = holding({
        userId: "u-a",
        symbol: "SAP AG",
        assetClass: "eu_equity",
        accountId: DEPOT.id,
        qty: 5,
        last: 230,
      });
      const b = holding({
        userId: "u-b",
        symbol: "SAP",
        assetClass: "eu_equity",
        accountId: DEPOT.id,
        qty: 5,
        last: 230,
      });
      setInstrument("u-a", "SAP AG", {
        assetClass: "eu_equity",
        pricingTicker: "SAP",
      });
      state.holdings = order[0] === "u-a" ? [a, b] : [b, a];
      state.users = [...order];
      await runCron();
      const sapCalls = state.stockCalls.filter((c) => c.symbol === "SAP");
      expect(sapCalls).toEqual([
        {
          symbol: "SAP",
          pricingTicker: null,
          name: null,
          wkn: null,
          isin: null,
          sharedKey: true,
        },
      ]);
      expect(cacheRow("SAP", "eu_equity")?.price).toBe("230.000000");
      expect(lastPriceOf("u-a")).toBe(230);
      expect(lastPriceOf("u-b")).toBe(230);
    },
  );
});

function lastUpdate(userId: string) {
  return [...state.holdingUpdates].reverse().find((h) => h.userId === userId);
}

describe("F-NEW-1: priceUpdatedAt / history only when a live mark was applied", () => {
  function aaplHolder(last = 200, avgCost: string | null = "200") {
    const h = holding({
      userId: "u-b",
      symbol: "AAPL",
      assetClass: "us_equity",
      accountId: DEPOT.id,
      qty: 10,
      last,
    });
    h.avgCost = avgCost;
    state.holdings = [h];
    state.users = ["u-b"];
  }

  it("fresh shared quote applied → timestamp bumped, history written", async () => {
    aaplHolder();
    await runCron();
    expect(lastPriceOf("u-b")).toBe(205);
    expect(lastUpdate("u-b")?.priceUpdatedAt).toBeInstanceOf(Date);
    expect(state.historyWrites).toHaveLength(1);
  });

  it("no price row (vendor returns nothing) → no bump, no history", async () => {
    aaplHolder();
    state.stockOverride.set("AAPL", undefined);
    await runCron();
    expect(cacheRow("AAPL", "us_equity")).toBeUndefined();
    expect(lastPriceOf("u-b")).toBe(200);
    expect(lastUpdate("u-b")).not.toHaveProperty("priceUpdatedAt");
    expect(state.historyWrites).toEqual([]);
  });

  it("post-cutoff but hours-old row → no bump, no history", async () => {
    aaplHolder(205, "200");
    state.cache = [
      {
        symbol: "AAPL",
        assetClass: "us_equity",
        price: "205.000000",
        currency: "EUR",
        source: "yfinance_fx",
        fetchedAt: new Date(TEST_NOW - 3 * 60 * MIN),
      },
    ];
    state.stockOverride.set("AAPL", undefined);
    await runCron();
    expect(lastUpdate("u-b")).not.toHaveProperty("priceUpdatedAt");
    expect(state.historyWrites).toEqual([]);
  });

  it("per-holding 10× guard rejects the mark → no bump, no history", async () => {
    aaplHolder(200, "200");
    // A fresh (not refetched) shared row 25× the holding's book and last.
    state.cache = [
      {
        symbol: "AAPL",
        assetClass: "us_equity",
        price: "5000.000000",
        currency: "EUR",
        source: "yfinance_fx",
        fetchedAt: new Date(TEST_NOW - 2 * MIN),
      },
    ];
    await runCron();
    expect(lastPriceOf("u-b")).toBe(200);
    expect(lastUpdate("u-b")).not.toHaveProperty("priceUpdatedAt");
    expect(state.historyWrites).toEqual([]);
  });

  it("household coin with no quote this run → no bump", async () => {
    state.holdings = [
      holding({
        userId: "u-a",
        symbol: "PEPE",
        assetClass: "bitcoin",
        accountId: WALLET.id,
        qty: 1,
        last: 0.00001,
      }),
    ];
    state.users = ["u-a"];
    setInstrument("u-a", "PEPE", {
      assetClass: "bitcoin",
      pricingTicker: "PEPE",
      coingeckoId: "pepe",
    });
    state.coinOverride.set("pepe", undefined);
    await runCron();
    expect(lastUpdate("u-a")).not.toHaveProperty("priceUpdatedAt");
  });
});

describe("R1: a holding stamped pre-fix > 10× off does not veto a trusted fresh row", () => {
  function ethHolderAtBtcPrice(avgCost: string | null) {
    const h = holding({
      userId: "u-b",
      symbol: "ETH",
      assetClass: "bitcoin",
      accountId: WALLET.id,
      qty: 2,
      last: 60_500, // stamped from the poisoned shared ETH row (BTC price)
    });
    h.avgCost = avgCost;
    h.costBasisBase = avgCost == null ? null : h.costBasisBase;
    state.holdings = [h];
    state.users = ["u-b"];
    // Fresh correct shared ETH row (tagged, post-cutoff, not refetched).
    state.cache = [
      {
        symbol: "ETH",
        assetClass: "bitcoin",
        price: "2480.000000",
        currency: "EUR",
        source: "coingecko:ethereum",
        fetchedAt: new Date(TEST_NOW - 2 * MIN),
      },
    ];
  }

  it("no avg cost: the trusted fresh ETH row applies (was rejected forever)", async () => {
    ethHolderAtBtcPrice(null);
    await runCron();
    expect(lastPriceOf("u-b")).toBe(2_480);
    expect(lastUpdate("u-b")?.priceUpdatedAt).toBeInstanceOf(Date);
  });

  it("avg cost that vouches: applies", async () => {
    ethHolderAtBtcPrice("2400");
    await runCron();
    expect(lastPriceOf("u-b")).toBe(2_480);
  });

  it("never stricter: avg cost far off but a correct stored last still vouches", async () => {
    // Long-held 30-bagger: avg cost 80, correctly stamped last 2450.
    const h = holding({
      userId: "u-b",
      symbol: "ETH",
      assetClass: "bitcoin",
      accountId: WALLET.id,
      qty: 2,
      last: 2_450,
    });
    h.avgCost = "80";
    state.holdings = [h];
    state.users = ["u-b"];
    state.cache = [
      {
        symbol: "ETH",
        assetClass: "bitcoin",
        price: "2480.000000",
        currency: "EUR",
        source: "coingecko:ethereum",
        fetchedAt: new Date(TEST_NOW - 2 * MIN),
      },
    ];
    await runCron();
    expect(lastPriceOf("u-b")).toBe(2_480);
  });
});

describe("M-2 × R1: an eToro SOL stock does not take Solana", () => {
  it("stays at 2 and is not stamped, and a newer no-cost holding keeps the 10× check", async () => {
    state.accounts = [
      ...state.accounts,
      {
        id: "acc-etoro",
        accountType: "bank_portfolio",
        name: "eToro",
        institutionName: "eToro",
      },
    ];
    const sol = holding({
      userId: "u-sol",
      symbol: "SOL",
      assetClass: "us_equity",
      accountId: "acc-etoro",
      qty: 100,
      last: 2,
    });
    sol.avgCost = null;
    // ISIN is the stock identity. Without it, SOL on eToro is the coin.
    setInstrument("u-sol", "SOL", {
      isin: "US75971T3014",
      pricingTicker: "SOL",
    });
    const newer = holding({
      userId: "u-new",
      symbol: "AAPL",
      assetClass: "us_equity",
      accountId: DEPOT.id,
      qty: 10,
      last: 20,
    });
    newer.avgCost = null;
    newer.priceUpdatedAt = new Date(TEST_NOW);
    state.holdings = [sol, newer];
    state.users = ["u-sol", "u-new"];
    state.coinOverride.set("solana", 130);
    state.cache = [
      {
        symbol: "SOL",
        assetClass: "bitcoin",
        price: "130.000000",
        currency: "EUR",
        source: "coingecko:solana",
        fetchedAt: new Date(TEST_NOW - 2 * MIN),
      },
    ];
    await runCron();
    expect(lastPriceOf("u-sol")).toBe(2);
    expect(lastUpdate("u-sol")).not.toHaveProperty("priceUpdatedAt");
    expect(state.coinCalls.flat()).not.toContain("solana");
    // 205 / 20 is over 10×. The stamp is after the cutoff, so the check stays.
    expect(lastPriceOf("u-new")).toBe(20);
    expect(lastUpdate("u-new")).not.toHaveProperty("priceUpdatedAt");
  });
});
