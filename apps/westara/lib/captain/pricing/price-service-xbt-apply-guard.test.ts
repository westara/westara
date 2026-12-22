/**
 * The xbt.live apply exemption must not widen the 10×
 * price-apply guard. Drives applyCachedPricesInDb. A rejected mark leaves
 * lastPrice at the unpriced 0 when the book had none, or at the previous mark.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { coingeckoSourceTag } from "@/lib/captain/pricing/crypto-pricing-route-shared";
import {
  isPriceMarkWithinAttention,
  PRICE_MARK_ATTENTION_MS,
} from "@/lib/captain/pricing/price-ttl-shared";
import { isSharedRowFetchedAfterFix } from "@/lib/captain/pricing/shared-price-guard-shared";
import {
  XBT_LIVE_SOURCE,
  XBT_MARK_MAX_EUR,
} from "@/lib/captain/pricing/xbt-live-shared";
import { profiles } from "@/lib/db/auth-schema";
import {
  accounts,
  etoroConnectConnections,
  holdings,
  priceCache,
} from "@/lib/db/domain-schema";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const BOOK_EUR = 1;
const CACHED_MARK_EUR = 248;
const OLD_EQUITY_LAST_EUR = 2.4;

const harness = vi.hoisted(() => {
  type HoistedRow = Record<string, unknown>;
  const state = {
    tables: new Map<unknown, HoistedRow[]>(),
    holdingUpdates: [] as HoistedRow[],
    warns: [] as Array<{ event: string; fields: HoistedRow }>,
    historyWrites: [] as HoistedRow[],
  };

  function queryResult(rows: HoistedRow[]) {
    const promise = Promise.resolve(rows);
    const q = {
      // biome-ignore lint/suspicious/noThenProperty: drizzle builders are thenable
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
      values: () => ({
        onConflictDoUpdate: async () => {},
      }),
    }),
    update: () => ({
      set: (patch: HoistedRow) => ({
        where: async () => {
          state.holdingUpdates.push(patch);
        },
      }),
    }),
  };

  return { state, fakeDb };
});

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => unknown) => fn(harness.fakeDb),
  withOwnerDb: (fn: (db: unknown) => unknown) => fn(harness.fakeDb),
  withUserDb: (_userId: string, fn: (db: unknown) => unknown) =>
    fn(harness.fakeDb),
  withCronTenantDb: (_userId: string, fn: (db: unknown) => unknown) =>
    fn(harness.fakeDb),
}));
vi.mock("@/lib/db/asset-class-compat", () => ({
  assetClassForDbWrite: async (_db: unknown, assetClass: string) => assetClass,
}));
vi.mock("@/lib/db/deadlock-retry", () => ({
  withDeadlockRetry: (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/logger", () => ({
  logger: {
    warn: (event: string, fields?: Row) => {
      harness.state.warns.push({ event, fields: fields ?? {} });
    },
    info: () => {},
    error: () => {},
  },
}));
vi.mock("@/lib/captain/pricing/instruments", () => ({
  getUserInstrumentsBySymbols: async () => new Map(),
}));
vi.mock("@/lib/captain/pricing/price-history-service", () => ({
  recordTodayClose: async (instrument: Row, close: number) => {
    harness.state.historyWrites.push({ ...instrument, close });
  },
  appendPriceHistoryBarIfAbsent: async () => {},
  appendXbtReferenceSeriesIfAbsent: async () => 0,
  countStoredPriceHistoryDays: async () => 0,
}));
vi.mock("@/lib/captain/fleet/holdings-currency-heal", () => ({
  healHoldingBookCurrenciesInDb: async () => {},
}));
vi.mock("@/lib/captain/budget/budget-cash-fx-snapshot", () => ({
  fxCashWalletAccountIdsForUser: async () => new Set<string>(),
}));
vi.mock("@/lib/captain/fx/fx-service", () => ({
  getFxRateQuote: async () => ({ rate: 1, source: "ecb" }),
  getFxRatesToBase: async () => new Map([["EUR", 1]]),
  refreshFxRates: async () => {},
  resolveUsdEurRateForMark: async () => 1,
}));

const { applyCachedPricesInDb } = await import(
  "@/lib/captain/pricing/price-service"
);

type HoldingSeed = {
  id: string;
  accountId: string;
  symbol: string;
  assetClass: string;
  /** Null when the opening has no mark yet. */
  lastPrice: number | null;
};

function seed(input: {
  holding: HoldingSeed;
  accountType: string;
  accountName: string;
  cache: {
    symbol: string;
    assetClass: string;
    price: number;
    source: string;
    fetchedAt: Date;
  };
}) {
  const { holding, cache } = input;
  const last = holding.lastPrice;
  harness.state.tables.set(profiles, [{ id: "u1", baseCurrency: "EUR" }]);
  harness.state.tables.set(etoroConnectConnections, []);
  harness.state.tables.set(accounts, [
    {
      id: holding.accountId,
      userId: "u1",
      accountType: input.accountType,
      name: input.accountName,
      institutionName: null,
      nativeCurrency: "EUR",
      isPortemonnaie: false,
    },
  ]);
  harness.state.tables.set(holdings, [
    {
      id: holding.id,
      userId: "u1",
      accountId: holding.accountId,
      symbol: holding.symbol,
      name: holding.symbol,
      assetClass: holding.assetClass,
      currency: "EUR",
      quantity: "1",
      avgCost: String(BOOK_EUR),
      costBasis: "1.00",
      costBasisBase: "1.00",
      lastPriceNative: last == null ? null : String(last),
      lastPrice: last == null ? null : String(last),
      marketValue: last == null ? null : String(last),
      priceUpdatedAt: last == null ? null : new Date("2026-10-20T12:00:00Z"),
    },
  ]);
  harness.state.tables.set(priceCache, [
    {
      symbol: cache.symbol,
      assetClass: cache.assetClass,
      price: String(cache.price),
      currency: "EUR",
      source: cache.source,
      fetchedAt: cache.fetchedAt,
      changePct: null,
      volume: null,
    },
  ]);
}

async function applyOnce(): Promise<Row> {
  await applyCachedPricesInDb(harness.fakeDb as never, "u1");
  expect(harness.state.holdingUpdates).toHaveLength(1);
  return harness.state.holdingUpdates[0] as Row;
}

function expectRejectedMark(
  update: Row,
  expectedLast: number,
  rejectedMark: number,
) {
  expect(Number(update.lastPrice)).toBeCloseTo(expectedLast, 6);
  expect(Number(update.lastPriceNative)).toBeCloseTo(expectedLast, 6);
  expect(Number(update.lastPrice)).not.toBeCloseTo(rejectedMark, 2);
  expect(Number(update.marketValue)).not.toBeCloseTo(rejectedMark, 0);
  expect(update).not.toHaveProperty("priceUpdatedAt");
  expect(harness.state.historyWrites).toEqual([]);
}

function expectGuardSaw(mark: number) {
  const skipped = harness.state.warns.find(
    (entry) => entry.event === "prices.apply.implausible_cache_skipped",
  );
  expect(skipped?.fields.cachedPriceNative).toBe(mark);
  expect(skipped?.fields.avgCostNative).toBe(BOOK_EUR);
}

beforeEach(() => {
  harness.state.tables = new Map();
  harness.state.holdingUpdates = [];
  harness.state.warns = [];
  harness.state.historyWrites = [];
});

describe("price apply guard outside the xbt.live exemption", () => {
  it("rejects a fresh 248 EUR cache on BTC booked at 1 EUR and leaves lastPrice unpriced", async () => {
    const fetchedAt = new Date();
    seed({
      holding: {
        id: "h-btc",
        accountId: "acc-btc",
        symbol: "BTC",
        assetClass: "bitcoin",
        lastPrice: null,
      },
      accountType: "btc_wallet",
      accountName: "Bitcoin",
      cache: {
        symbol: "BTC",
        assetClass: "bitcoin",
        price: CACHED_MARK_EUR,
        source: coingeckoSourceTag("bitcoin"),
        fetchedAt,
      },
    });

    const update = await applyOnce();

    // Stored last was null. Mark-to-market writes the unpriced 0, not 248.
    expectRejectedMark(update, 0, CACHED_MARK_EUR);
    expectGuardSaw(CACHED_MARK_EUR);
    expect(
      harness.state.warns.some(
        (entry) => entry.event === "pricing.xbt_live.mark_skipped",
      ),
    ).toBe(false);
  });

  it("rejects a fresh 248 EUR cache on an equity booked at 1 EUR and keeps the old lastPrice", async () => {
    seed({
      holding: {
        id: "h-eq",
        accountId: "acc-depot",
        symbol: "SAP",
        assetClass: "eu_equity",
        lastPrice: OLD_EQUITY_LAST_EUR,
      },
      accountType: "bank_portfolio",
      accountName: "Depot",
      cache: {
        symbol: "SAP",
        assetClass: "eu_equity",
        price: CACHED_MARK_EUR,
        source: "yahoo",
        fetchedAt: new Date(),
      },
    });

    const update = await applyOnce();

    expectRejectedMark(update, OLD_EQUITY_LAST_EUR, CACHED_MARK_EUR);
    expectGuardSaw(CACHED_MARK_EUR);
  });

  it("rejects a stale xbt.live mark on XBT* booked at 1 EUR", async () => {
    const fetchedAt = new Date(Date.now() - PRICE_MARK_ATTENTION_MS - 60_000);
    expect(isSharedRowFetchedAfterFix(fetchedAt)).toBe(true);
    expect(isPriceMarkWithinAttention(fetchedAt)).toBe(false);
    expect(CACHED_MARK_EUR).toBeLessThanOrEqual(XBT_MARK_MAX_EUR);

    seed({
      holding: {
        id: "h-xbt-stale",
        accountId: "acc-xbt",
        symbol: "BTCB2",
        assetClass: "bitcoin",
        lastPrice: null,
      },
      accountType: "btc_wallet",
      accountName: "BLAKE2b",
      cache: {
        symbol: "BTCB2",
        assetClass: "bitcoin",
        price: CACHED_MARK_EUR,
        source: XBT_LIVE_SOURCE,
        fetchedAt,
      },
    });

    const update = await applyOnce();

    expectRejectedMark(update, 0, CACHED_MARK_EUR);
    expectGuardSaw(CACHED_MARK_EUR);
    expect(harness.state.warns).toContainEqual({
      event: "pricing.xbt_live.mark_skipped",
      fields: { reason: "rejected" },
    });
  });

  it("rejects an over-cap xbt.live mark on XBT* booked at 1 EUR", async () => {
    const overCap = XBT_MARK_MAX_EUR + 1;
    const fetchedAt = new Date();
    expect(overCap).toBeGreaterThan(XBT_MARK_MAX_EUR);
    expect(isPriceMarkWithinAttention(fetchedAt)).toBe(true);

    seed({
      holding: {
        id: "h-xbt-cap",
        accountId: "acc-xbt",
        symbol: "BTCB2",
        assetClass: "bitcoin",
        lastPrice: null,
      },
      accountType: "btc_wallet",
      accountName: "BLAKE2b",
      cache: {
        symbol: "BTCB2",
        assetClass: "bitcoin",
        price: overCap,
        source: XBT_LIVE_SOURCE,
        fetchedAt,
      },
    });

    const update = await applyOnce();

    expectRejectedMark(update, 0, overCap);
    expectGuardSaw(overCap);
    expect(harness.state.warns).toContainEqual({
      event: "pricing.xbt_live.mark_skipped",
      fields: { reason: "rejected" },
    });
  });
});
