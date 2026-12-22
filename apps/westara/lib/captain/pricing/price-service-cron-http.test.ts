/**
 * Cron shared-cache refresh with the real quote router. Only vendor HTTP is
 * stubbed. Seeded price_cache rows are old; a stock, a listing key, an
 * FX-converted US stock, and an allowlisted coin must all get a new fetched_at.
 *
 * 60D.F is quoted only on Polygon XETR:60D. Yahoo charts for that local 404,
 * and the two Polygon symbols a listing-as-itself fetch still requests
 * (XFRA:60D, 60D.F) 404 as well. The pre-S0 EU venue list is what finds it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { profiles } from "@/lib/db/auth-schema";
import { holdings, priceCache } from "@/lib/db/domain-schema";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const SEEDED_AT = new Date("2026-10-02T17:00:00.000Z");
/** Monday-after window is irrelevant: this instant is still a Berlin session. */
const TEST_NOW = Date.parse("2026-10-02T19:30:00.000Z");
const USD_EUR = 0.885;

const state = vi.hoisted(() => ({
  currentUser: null as string | null,
  holdings: [] as Row[],
  cache: [] as Row[],
  instruments: new Map<string, Map<string, Row>>(),
  users: [] as string[],
  fetchedUrls: [] as string[],
}));

function queryResult(rows: Row[]) {
  const promise = Promise.resolve(rows);
  const q = {
    // biome-ignore lint/suspicious/noThenProperty: drizzle query builders are thenable
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
    limit: async (n: number) => rows.slice(0, n),
    orderBy: () => q,
    groupBy: () => q,
  };
  return q;
}

function rowsFor(table: unknown): Row[] {
  if (table === holdings) {
    return state.holdings.filter(
      (h) => state.currentUser == null || h.userId === state.currentUser,
    );
  }
  if (table === priceCache) return state.cache;
  if (table === profiles) return [{ baseCurrency: "EUR" }];
  return [];
}

function upsertCache(v: Row) {
  const i = state.cache.findIndex(
    (r) => r.symbol === v.symbol && r.assetClass === v.assetClass,
  );
  const next = {
    ...(i >= 0 ? state.cache[i] : {}),
    ...v,
    fetchedAt: v.fetchedAt ?? new Date(),
  };
  if (i >= 0) state.cache[i] = next;
  else state.cache.push(next);
}

const fakeDb = {
  execute: async () => ({ rows: [{ enumlabel: "bitcoin" }] }),
  select: () => ({
    from: (table: unknown) => ({
      where: () => queryResult(rowsFor(table)),
      orderBy: () => queryResult(rowsFor(table)),
      leftJoin: () => ({
        where: () => queryResult(rowsFor(table)),
        leftJoin: () => ({
          where: () => queryResult(rowsFor(table)),
        }),
      }),
    }),
  }),
  insert: (table: unknown) => ({
    values: (v: Row) => ({
      onConflictDoUpdate: async () => {
        if (table === priceCache) upsertCache(v);
      },
      onConflictDoNothing: async () => {},
    }),
  }),
  update: () => ({
    set: () => ({
      where: async () => {},
    }),
  }),
  delete: () => ({
    where: () => ({
      returning: async () => [],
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
vi.mock("@/lib/db/deadlock-retry", () => ({
  withDeadlockRetry: (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/db/cron-queries", () => ({
  listFleetUserIds: async () => state.users,
  listDistinctFleetSymbols: async () => [],
  listFleetPricingHoldingRows: async () =>
    state.holdings.map((h) => {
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
        accountId: h.accountId,
        accountType: "bank_portfolio",
        accountName: "Depot",
        institutionName: null,
        etoroConnected: false,
        pricingTicker: inst?.pricingTicker ?? null,
        instrumentName: inst?.name ?? null,
        instrumentCoingeckoId: inst?.coingeckoId ?? null,
        instrumentIsin: inst?.isin ?? null,
        etoroInstrumentType: null,
      };
    }),
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: () => {}, error: () => {}, info: () => {}, debug: () => {} },
}));
vi.mock("@/lib/captain/pricing/pricing-credentials", () => ({
  resolvePricingCredentials: async () => ({
    polygonApiKey: "test-polygon-key",
    finnhubApiKey: null,
    coingeckoApiKey: null,
    alphaVantageApiKey: null,
    eurUsdFallback: 0.92,
    sources: {
      polygon: "none",
      finnhub: "none",
      coingecko: "free",
      alphaVantage: "none",
    },
    userKeysAllowed: false,
  }),
}));
vi.mock("@/lib/captain/pricing/price-history-service", () => ({
  recordTodayClose: async () => {},
  appendPriceHistoryBar: async () => false,
}));
vi.mock("@/lib/captain/fleet/holdings-currency-heal", () => ({
  healHoldingBookCurrenciesInDb: async () => 0,
}));

const { refreshAllFleetPrices } = await import(
  "@/lib/captain/pricing/price-service"
);

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function chart(price: number, currency: string, previous = price) {
  return jsonResponse({
    chart: {
      result: [
        {
          meta: {
            regularMarketPrice: price,
            chartPreviousClose: previous,
            currency,
            shortName: "Quoted",
          },
        },
      ],
    },
  });
}

const TOPICUS_USD = 56 / USD_EUR;

/**
 * Vendor HTTP only. 60D.F's Frankfurt/Yahoo symbols 404; the quote exists
 * solely as Polygon XETR:60D (an EU venue the listing-as-itself fetch dropped).
 */
function vendorFetch(url: string) {
  state.fetchedUrls.push(url);
  const decoded = decodeURIComponent(url).toUpperCase();
  if (url.includes("api.coingecko.com")) {
    return jsonResponse({
      bitcoin: { eur: 75_000, eur_24h_change: 0.4 },
    });
  }
  if (url.includes("/v1/finance/search")) {
    return jsonResponse({ quotes: [] });
  }
  if (decoded.includes("API.POLYGON.IO")) {
    if (decoded.includes("C:USDEUR")) {
      return jsonResponse({ results: [{ c: USD_EUR }] });
    }
    if (decoded.includes("XETR:60D")) {
      if (decoded.includes("/LAST/TRADE/")) {
        return jsonResponse({ results: { p: TOPICUS_USD } });
      }
      return jsonResponse({
        results: [{ c: TOPICUS_USD, o: TOPICUS_USD }],
      });
    }
    return jsonResponse({}, 404);
  }
  if (decoded.includes("USDEUR")) {
    return chart(USD_EUR, "EUR");
  }
  if (decoded.includes("=X")) {
    const to = /([A-Z]{3})=X/.exec(decoded)?.[1] ?? "EUR";
    return chart(1.1, to);
  }
  const symbol = decoded.match(/\/CHART\/([^?]+)/)?.[1] ?? "";
  if (symbol.startsWith("SAP")) return chart(186, "EUR", 180);
  if (symbol.startsWith("AAPL")) return chart(210, "USD", 205);
  return jsonResponse({ chart: { result: [] } }, 404);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TEST_NOW);
  state.currentUser = null;
  state.holdings = [];
  state.cache = [];
  state.instruments = new Map();
  state.users = ["user-1"];
  state.fetchedUrls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      return vendorFetch(url);
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function holding(input: {
  symbol: string;
  assetClass: string;
  currency: string;
  last: number;
}): Row {
  return {
    id: `user-1-${input.symbol}`,
    userId: "user-1",
    accountId: "acc-depot",
    symbol: input.symbol,
    name: input.symbol,
    assetClass: input.assetClass,
    currency: input.currency,
    quantity: "1",
    avgCost: String(input.last),
    costBasisBase: String(input.last),
    lastPriceNative: String(input.last),
    lastPrice: String(input.last),
    marketValue: String(input.last),
    priceUpdatedAt: SEEDED_AT,
  };
}

function cacheRow(input: {
  symbol: string;
  assetClass: string;
  price: number;
  source: string;
}) {
  state.cache.push({
    symbol: input.symbol,
    assetClass: input.assetClass,
    price: input.price.toFixed(6),
    currency: "EUR",
    changePct: "0.1000",
    source: input.source,
    fetchedAt: SEEDED_AT,
  });
}

function setInstrument(symbol: string, inst: Row) {
  const mine = state.instruments.get("user-1") ?? new Map<string, Row>();
  mine.set(symbol, { symbol, ...inst });
  state.instruments.set("user-1", mine);
}

function seedFleet(prices: {
  sap: number;
  topicus: number;
  aapl: number;
  btc: number;
  btcSource: string;
}) {
  state.holdings = [
    holding({
      symbol: "SAP",
      assetClass: "eu_equity",
      currency: "EUR",
      last: prices.sap,
    }),
    holding({
      symbol: "TOI",
      assetClass: "eu_equity",
      currency: "EUR",
      last: prices.topicus,
    }),
    holding({
      symbol: "AAPL",
      assetClass: "us_equity",
      currency: "USD",
      last: prices.aapl,
    }),
    holding({
      symbol: "BTC",
      assetClass: "bitcoin",
      currency: "EUR",
      last: prices.btc,
    }),
  ];
  setInstrument("TOI", { pricingTicker: "60D.F", assetClass: "eu_equity" });
  cacheRow({
    symbol: "SAP",
    assetClass: "eu_equity",
    price: prices.sap,
    source: "yfinance_fx",
  });
  cacheRow({
    symbol: "60D.F",
    assetClass: "eu_equity",
    price: prices.topicus,
    source: "yfinance_fx",
  });
  cacheRow({
    symbol: "AAPL",
    assetClass: "us_equity",
    price: prices.aapl,
    source: "yfinance_fx",
  });
  cacheRow({
    symbol: "BTC",
    assetClass: "bitcoin",
    price: prices.btc,
    source: prices.btcSource,
  });
}

async function runCron() {
  return refreshAllFleetPrices({
    shard: 0,
    shards: 1,
    cursor: null,
    limit: null,
    refreshCache: true,
    applyBudgetMs: 60_000,
  });
}

function row(symbol: string, assetClass: string) {
  return state.cache.find(
    (r) => r.symbol === symbol && r.assetClass === assetClass,
  );
}

function fetchedAtMs(symbol: string, assetClass: string): number {
  const value = row(symbol, assetClass)?.fetchedAt;
  if (value instanceof Date) return value.getTime();
  return Date.parse(String(value));
}

describe("cron refresh writes shared price_cache through vendor HTTP", () => {
  it("refreshes a stock, a listing key, an FX stock, and an allowlisted coin", async () => {
    seedFleet({
      sap: 180,
      topicus: 55,
      aapl: 180,
      btc: 74_000,
      btcSource: "coingecko",
    });

    const outcome = await runCron();
    const errors = outcome.results.flatMap((r) => r.errors);
    const detail = JSON.stringify(
      {
        errors,
        cache: outcome.cache,
        urls: state.fetchedUrls.map((u) => u.split("?")[0]),
      },
      null,
      2,
    );

    for (const key of [
      ["SAP", "eu_equity"],
      ["60D.F", "eu_equity"],
      ["AAPL", "us_equity"],
      ["BTC", "bitcoin"],
    ] as const) {
      expect(fetchedAtMs(key[0], key[1]), detail).toBeGreaterThan(
        SEEDED_AT.getTime(),
      );
    }
    expect(Number(row("AAPL", "us_equity")?.price), detail).toBeCloseTo(
      210 * USD_EUR,
      2,
    );
    expect(Number(row("60D.F", "eu_equity")?.price), detail).toBeCloseTo(56, 2);
    expect(row("BTC", "bitcoin")?.source).toBe("coingecko:bitcoin");
    expect(String(row("60D.F", "eu_equity")?.source)).toMatch(/^polygon_/);
  });
});
