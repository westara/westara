import { beforeEach, describe, expect, it, vi } from "vitest";

import { holdings, priceCache, userInstruments } from "@/lib/db/domain-schema";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  instruments: [] as Row[],
  holdings: [] as Row[],
  cache: [] as Row[],
  holdingSets: [] as Row[],
  cacheWrites: [] as Row[],
  probeCalls: 0,
  geckoSymbols: [] as string[],
  xbtCalls: 0,
  xbtFetch: (async () => null) as () => Promise<{
    date: string;
    priceUsd: number;
  } | null>,
}));

function rowsFor(table: unknown): Row[] {
  if (table === userInstruments) return state.instruments;
  if (table === holdings) return state.holdings;
  if (table === priceCache) return state.cache;
  return [];
}

function query(rows: Row[]) {
  const promise = Promise.resolve(rows);
  const chain = {
    where: () => chain,
    limit: async (n: number) => rows.slice(0, n),
    // biome-ignore lint/suspicious/noThenProperty: drizzle builders are thenable
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  };
  return chain;
}

const fakeDb = {
  select: () => ({
    from: (table: unknown) => query(rowsFor(table)),
  }),
  insert: (table: unknown) => ({
    values: (v: Row) => {
      const row = {
        id: "row-1",
        quoteMode: "market",
        quoteVerifiedAt: null,
        isin: null,
        wkn: null,
        coingeckoId: null,
        name: null,
        ...v,
      };
      rowsFor(table).push(row);
      return {
        returning: async () => [row],
        onConflictDoUpdate: async () => {
          if (table === priceCache) state.cacheWrites.push(v);
        },
      };
    },
  }),
  update: (table: unknown) => ({
    set: (patch: Row) => {
      if (table === holdings) state.holdingSets.push(patch);
      const chain = {
        where: () => chain,
        returning: async () => {
          const rows = rowsFor(table);
          if (rows[0]) Object.assign(rows[0], patch);
          return rows;
        },
        // biome-ignore lint/suspicious/noThenProperty: drizzle builders are thenable
        then: (
          onFulfilled?: (value: unknown) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) => Promise.resolve(undefined).then(onFulfilled, onRejected),
      };
      return chain;
    },
  }),
};

vi.mock("@/lib/db", () => ({
  withOwnerDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withUserDb: (_u: string, fn: (db: unknown) => unknown) => fn(fakeDb),
  withServiceDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
}));
vi.mock("@/lib/db/asset-class-compat", () => ({
  assetClassForDbWrite: async (_db: unknown, assetClass: string) => assetClass,
  assetClassFromDbRow: (assetClass: string) => assetClass,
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
vi.mock("@/lib/captain/pricing/quote-probe", () => ({
  probeInstrumentQuote: async () => {
    state.probeCalls += 1;
    throw new Error("probe should not run for BTCB2");
  },
}));
vi.mock("@/lib/captain/pricing/coingecko-client", () => ({
  fetchCoinGeckoPrices: async (symbols: string[]) => {
    state.geckoSymbols.push(...symbols);
    return new Map();
  },
}));
vi.mock("@/lib/captain/pricing/yfinance-client", () => ({
  fetchYfinanceQuote: async () => {
    throw new Error("yahoo");
  },
}));
vi.mock("@/lib/captain/pricing/stock-quote-router", () => ({
  fetchRoutedStockQuoteEur: async () => {
    throw new Error("stock router");
  },
}));
vi.mock("@/lib/captain/fx/fx-service", () => ({
  getFxRatesToBase: async () => new Map([["EUR", 1]]),
  resolveUsdEurRateForMark: async () => 0.9,
}));
vi.mock("@/lib/captain/pricing/xbt-live-client", () => ({
  fetchXbtDailyReference: () => {
    state.xbtCalls += 1;
    return state.xbtFetch();
  },
  fetchXbtReferenceSnapshot: async () => {
    state.xbtCalls += 1;
    const reference = await state.xbtFetch();
    return {
      reference,
      livePrintUsd: null,
      skipReason: reference ? null : "parse",
    };
  },
  fetchXbtDailyReferenceSeries: async () => [],
}));
vi.mock("@/lib/captain/pricing/price-service", () => ({
  applyCachedPricesInDb: async () => {},
}));

const { upsertUserInstrumentInDb } = await import(
  "@/lib/captain/pricing/instruments"
);

function freshCache(price: string) {
  state.cache.push({
    symbol: "BTCB2",
    assetClass: "bitcoin",
    price,
    currency: "EUR",
    changePct: null,
    source: "xbt.live",
    fetchedAt: new Date(),
  });
}

beforeEach(() => {
  state.instruments = [];
  state.holdings = [
    {
      id: "h1",
      userId: "u1",
      symbol: "BTCB2",
      assetClass: "bitcoin",
      currency: "EUR",
      quantity: "2",
      avgCost: "1",
      costBasisBase: "2",
      lastPriceNative: "0",
      lastPrice: "0",
      marketValue: "0",
      priceUpdatedAt: null,
    },
  ];
  state.cache = [];
  state.holdingSets = [];
  state.cacheWrites = [];
  state.probeCalls = 0;
  state.geckoSymbols = [];
  state.xbtCalls = 0;
  state.xbtFetch = async () => null;
});

async function save() {
  return upsertUserInstrumentInDb(fakeDb as never, "u1", {
    symbol: "BTCB2",
    name: "XBT*",
    assetClass: "bitcoin",
    pricingTicker: "BTCB2",
    markQuoteVerified: true,
  });
}

function pricedSets() {
  return state.holdingSets.filter((patch) => "lastPrice" in patch);
}

describe("BTCB2 manual save", () => {
  it("marks the holding from a usable xbt.live cache row and does not fetch", async () => {
    freshCache("42.500000");
    const saved = await save();
    expect(saved.instrument.symbol).toBe("BTCB2");
    expect(state.xbtCalls).toBe(0);
    expect(state.cacheWrites).toHaveLength(0);
    expect(pricedSets()).toEqual([
      expect.objectContaining({
        lastPrice: "42.500000",
        lastPriceNative: "42.500000",
      }),
    ]);
    expect(state.probeCalls).toBe(0);
    expect(state.geckoSymbols).toEqual([]);
  });

  it("fetches the xbt.live daily reference when no cache row exists", async () => {
    state.xbtFetch = async () => ({ date: "2026-10-28", priceUsd: 20 });
    const saved = await save();
    expect(saved.probeSeededGlobalCache).toBe(true);
    expect(state.xbtCalls).toBe(1);
    expect(state.cacheWrites).toEqual([
      expect.objectContaining({
        symbol: "BTCB2",
        assetClass: "bitcoin",
        source: "xbt.live",
        price: "18.000000",
      }),
    ]);
    expect(pricedSets()[0]?.lastPrice).toBe("18.000000");
    expect(state.probeCalls).toBe(0);
    expect(state.geckoSymbols).toEqual([]);
  });

  it("keeps the save when xbt.live fails and leaves the holding unpriced", async () => {
    state.xbtFetch = async () => {
      throw new Error("xbt down");
    };
    const saved = await save();
    expect(saved.instrument.symbol).toBe("BTCB2");
    expect(saved.probeSeededGlobalCache).toBe(false);
    expect(pricedSets()).toHaveLength(0);
    expect(state.cacheWrites).toHaveLength(0);
    expect(state.probeCalls).toBe(0);
    expect(state.geckoSymbols).toEqual([]);
  });

  it("keeps the save when the xbt.live fetch times out", async () => {
    vi.useFakeTimers();
    state.xbtFetch = () => new Promise(() => {});
    const pending = save();
    await vi.advanceTimersByTimeAsync(4_000);
    const saved = await pending;
    vi.useRealTimers();
    expect(saved.instrument.symbol).toBe("BTCB2");
    expect(saved.probeSeededGlobalCache).toBe(false);
    expect(pricedSets()).toHaveLength(0);
    expect(state.probeCalls).toBe(0);
    expect(state.geckoSymbols).toEqual([]);
  });
});
