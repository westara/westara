/**
 * Opening balance on a BLAKE2b wallet → xbt.live mark → fleet row.
 * The fixture is the live `/api/v1/reference/latest` body from 2026-10-29.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  computePriceFeedStatus,
  priceFeedInstrumentPresent,
} from "@/lib/captain/pricing/instrument-feed-status-shared";
import { accounts, holdings, priceCache } from "@/lib/db/domain-schema";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const warns = vi.hoisted(() => [] as Array<{ event: string; fields: Row }>);

const state = vi.hoisted(() => ({
  holdings: [] as Row[],
  accounts: [] as Row[],
  cache: [] as Row[],
  fetchImpl: (async () => new Response("{}", { status: 200 })) as (
    url: string,
  ) => Promise<Response>,
  usdEur: null as number | null,
}));

function chain(rows: Row[]) {
  const promise = Promise.resolve(rows);
  const q = {
    where: () => q,
    orderBy: () => q,
    limit: async (n: number) => rows.slice(0, n),
    leftJoin: () => q,
    innerJoin: () => q,
    groupBy: () => q,
    // biome-ignore lint/suspicious/noThenProperty: drizzle builders are thenable
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  };
  return q;
}

function rowsFor(table: unknown): Row[] {
  if (table === holdings) return state.holdings;
  if (table === accounts) return state.accounts;
  if (table === priceCache) return state.cache;
  return [];
}

const fakeDb = {
  select: () => ({
    from: (table: unknown) => chain(rowsFor(table)),
  }),
  selectDistinct: () => ({
    from: (table: unknown) => chain(rowsFor(table)),
  }),
  insert: (table: unknown) => ({
    values: (v: Row) => {
      const bucket = rowsFor(table);
      const row: Row = { ...v, fetchedAt: v.fetchedAt ?? new Date() };
      return {
        returning: async () => [row],
        onConflictDoUpdate: async () => {
          if (table !== priceCache) {
            bucket.push(row);
            return;
          }
          const hit = bucket.find(
            (existing) =>
              existing.symbol === row.symbol &&
              existing.assetClass === row.assetClass,
          );
          if (hit) Object.assign(hit, row);
          else bucket.push(row);
        },
      };
    },
  }),
  update: (table: unknown) => ({
    set: (patch: Row) => {
      const q = {
        where: () => q,
        returning: async () => rowsFor(table),
        // biome-ignore lint/suspicious/noThenProperty: drizzle builders are thenable
        then: (
          onFulfilled?: (value: unknown) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) => {
          if (table === holdings && state.holdings[0]) {
            Object.assign(state.holdings[0], patch);
          }
          return Promise.resolve(undefined).then(onFulfilled, onRejected);
        },
      };
      return q;
    },
  }),
};

vi.mock("@/lib/db", () => ({
  withOwnerDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withUserDb: (_userId: string, fn: (db: unknown) => unknown) => fn(fakeDb),
  withServiceDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
}));
vi.mock("@/lib/db/asset-class-compat", () => ({
  assetClassForDbWrite: async (_db: unknown, assetClass: string) => assetClass,
  assetClassFromDbRow: (assetClass: string) => assetClass,
}));
vi.mock("@/lib/db/deadlock-retry", () => ({
  withDeadlockRetry: (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/logger", () => ({
  logger: {
    warn: (event: string, fields?: Row) => {
      warns.push({ event, fields: fields ?? {} });
    },
    error: () => {},
    info: () => {},
  },
}));
vi.mock("@/lib/captain/fx/fx-service", () => ({
  getFxRatesToBase: async () => new Map([["EUR", 1]]),
  resolveUsdEurRateForMark: async () => state.usdEur,
  getFxRateQuote: async () => ({
    rate: state.usdEur ?? 0,
    source: state.usdEur == null ? "missing" : "ecb",
  }),
}));
vi.mock("@/lib/captain/fleet/holdings-currency-heal", () => ({
  healHoldingBookCurrenciesInDb: async () => {},
}));
vi.mock("@/lib/captain/fleet/sparkline-history", () => ({
  getSparklineClosesForInstruments: async () => new Map(),
}));
vi.mock("@/lib/captain/fleet/booking-cash-fleet", () => ({
  loadBookingCashFleet: async () => ({ heldBalances: new Map(), rows: [] }),
}));
vi.mock("@/lib/captain/reports/logbook", () => ({
  getLogbookNetQuantitiesByPositionForUserIds: async () => new Map(),
  getLastPurchaseDatesByPositionForUserIds: async () => new Map(),
  getLastCashActivityDatesByPositionForUserIds: async () => new Map(),
}));

const PROD_LATEST = {
  method: "xbt.live-ref-v1",
  last_final: {
    date: "2026-10-29",
    price_usd: 269.59373,
    open_usd: 266.1,
    high_usd: 280,
    low_usd: 250,
    close_usd: 270,
    volume_usd: 1,
    method: "xbt.live-ref-v1",
    finalized_at: "2026-10-30T01:07:22.966Z",
  },
  live: {
    price_usd: 261.57,
    source: "Neoxa XBT/USDC",
    at: "2026-10-30T02:00:00.000Z",
  },
};

const USD_EUR = 0.92;

const { parseXbtDailyReference } = await import(
  "@/lib/captain/pricing/xbt-live-shared"
);
const { resetXbtDailyReferenceCache } = await import(
  "@/lib/captain/pricing/xbt-live-client"
);
const { refreshXbtLiveMarkBestEffort } = await import(
  "@/lib/captain/reports/logbook-transactions-write"
);
const { loadFleetRowsFromDb } = await import("@/lib/captain/fleet/index");

function seedOpening() {
  state.accounts = [
    {
      id: "a1",
      userId: "u1",
      name: "BLAKE2b",
      accountType: "btc_wallet",
      network: "xbt",
      nativeCurrency: "EUR",
    },
  ];
  state.holdings = [
    {
      id: "h1",
      userId: "u1",
      accountId: "a1",
      symbol: "BTCB2",
      name: "XBT*",
      accountName: "BLAKE2b",
      accountType: "btc_wallet",
      institutionName: null,
      ownerLabel: null,
      assetClass: "bitcoin",
      currency: "EUR",
      quantity: "1",
      avgCost: "100",
      costBasis: "100",
      costBasisBase: "100",
      // In-transaction apply runs before the xbt.live fetch and stamps 0.
      lastPriceNative: "0",
      lastPrice: "0",
      marketValue: "100",
      unrealizedPnl: null,
      unrealizedPct: null,
      weightPct: null,
      sector: null,
      roic: null,
      ev: null,
      ebitda: null,
      notes: null,
      statementAsOf: null,
      priceUpdatedAt: null,
      momentumScore: null,
      momentumSignal: null,
    },
  ];
  state.cache = [];
  state.usdEur = USD_EUR;
  state.fetchImpl = async (url) => {
    if (String(url).includes("/reference/latest")) {
      return new Response(JSON.stringify(PROD_LATEST), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({ method: "xbt.live-ref-v1", data: [] }),
      {
        status: 200,
      },
    );
  };
}

beforeEach(() => {
  warns.length = 0;
  seedOpening();
  resetXbtDailyReferenceCache();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => state.fetchImpl(String(url))),
  );
});

async function bookThenFleet() {
  await refreshXbtLiveMarkBestEffort("u1", ["BTCB2"]);
  return loadFleetRowsFromDb(fakeDb as never, "u1");
}

function skipped(reason: string) {
  return warns.some(
    (entry) =>
      entry.event === "pricing.xbt_live.mark_skipped" &&
      entry.fields.reason === reason,
  );
}

function fleetValue(rows: Awaited<ReturnType<typeof bookThenFleet>>) {
  return rows.find((entry) => entry.symbol === "BTCB2")?.marketValue ?? 0;
}

describe("BLAKE2b opening balance mark on /fleet", () => {
  it("parses the prod payload from last_final.method, not the top-level method alone", () => {
    expect(parseXbtDailyReference(PROD_LATEST)).toEqual({
      date: "2026-10-29",
      priceUsd: 269.59373,
      method: "xbt.live-ref-v1",
    });
    expect(
      parseXbtDailyReference({
        method: "xbt.live-ref-v1",
        last_final: { date: "2026-10-29", price_usd: 269.59373 },
      }),
    ).toBeNull();
  });

  it("books 1 BTCB2 and shows a non-zero EUR market value on the fleet loader", async () => {
    const rows = await bookThenFleet();
    const row = rows.find((entry) => entry.symbol === "BTCB2");
    expect(row).toBeTruthy();
    expect(row?.marketValue).toBeGreaterThan(0);
    expect(row?.priceFeedStatus).not.toBe("unresolved");
    expect(row?.marketValue).toBeCloseTo(269.59373 * USD_EUR, 2);
  });

  it("logs http_status when the reference fetch is not ok and keeps the opening value", async () => {
    state.fetchImpl = async () => new Response("no", { status: 403 });
    const rows = await bookThenFleet();
    expect(fleetValue(rows)).toBe(100);
    expect(skipped("http_status")).toBe(true);
  });

  it("logs parse when the day has no reference method and keeps the opening value", async () => {
    state.fetchImpl = async () =>
      new Response(
        JSON.stringify({
          method: "xbt.live-ref-v1",
          last_final: { date: "2026-10-29", price_usd: 269.59373 },
          live: { price_usd: 261.57 },
        }),
        { status: 200 },
      );
    const rows = await bookThenFleet();
    expect(fleetValue(rows)).toBe(100);
    expect(skipped("parse")).toBe(true);
  });

  it("logs fx when USD/EUR is missing and keeps the opening value", async () => {
    state.usdEur = null;
    const rows = await bookThenFleet();
    expect(fleetValue(rows)).toBe(100);
    expect(skipped("fx")).toBe(true);
  });

  it("replaces a fresh BTC-priced BTCB2 row with the reference", async () => {
    state.cache.push({
      symbol: "BTCB2",
      assetClass: "bitcoin",
      price: "95000",
      currency: "EUR",
      source: "xbt.live",
      fetchedAt: new Date(),
      changePct: null,
    });
    const rows = await bookThenFleet();
    expect(fleetValue(rows)).toBeCloseTo(269.59373 * USD_EUR, 2);
    expect(skipped("rejected")).toBe(false);
  });

  it("logs rejected for a modest jump and keeps the opening value", async () => {
    state.cache.push({
      symbol: "BTCB2",
      assetClass: "bitcoin",
      price: "2000",
      currency: "EUR",
      source: "xbt.live",
      fetchedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      changePct: null,
    });
    const rows = await bookThenFleet();
    expect(fleetValue(rows)).toBe(100);
    expect(skipped("rejected")).toBe(true);
  });

  it("logs timeout when the on-add fetch exceeds the deadline", async () => {
    state.fetchImpl = () => new Promise(() => {});
    const rows = await bookThenFleet();
    expect(fleetValue(rows)).toBe(100);
    expect(skipped("timeout")).toBe(true);
  }, 10_000);

  it("attaches the mark on a later fetch after a timeout left the booking unmarked", async () => {
    state.fetchImpl = () => new Promise(() => {});
    const unmarked = await bookThenFleet();
    expect(fleetValue(unmarked)).toBe(100);
    seedOpening();
    resetXbtDailyReferenceCache();
    const marked = await bookThenFleet();
    expect(fleetValue(marked)).toBeCloseTo(269.59373 * USD_EUR, 2);
  }, 10_000);

  it("does not read a mark stored under XBT* instead of BTCB2", () => {
    expect(
      priceFeedInstrumentPresent({ symbol: "BTCB2", hasUserInstrument: false }),
    ).toBe(true);
    expect(
      computePriceFeedStatus({
        assetClass: "bitcoin",
        hasInstrument: true,
        priceUpdatedAt: null,
        lastPrice: 0,
      }),
    ).toBe("unresolved");
  });
});
