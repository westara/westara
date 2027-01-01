/**
 * Opening balance booked through createLogbookTransaction (POST
 * /api/logbook/transactions) must land an xbt.live EUR mark on /fleet.
 * The payload is the prod `/api/v1/reference/latest` body. Amount is 1 EUR,
 * the book cost qa1 used — far from the reference, which is the point.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accounts, holdings, priceCache } from "@/lib/db/domain-schema";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const logs = vi.hoisted(() => [] as Array<{ event: string; fields: Row }>);

const afterTasks = vi.hoisted(
  () => [] as Array<() => Promise<unknown> | unknown>,
);

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after: (task: () => Promise<unknown> | unknown) => {
      afterTasks.push(task);
    },
  };
});

const state = vi.hoisted(() => ({
  seq: 0,
  buckets: new Map<unknown, Row[]>(),
  fetchImpl: (async () => new Response("{}", { status: 200 })) as (
    url: string,
  ) => Promise<Response>,
  usdEur: null as number | null,
}));

function rowsFor(table: unknown): Row[] {
  let bucket = state.buckets.get(table);
  if (!bucket) {
    bucket = [];
    state.buckets.set(table, bucket);
  }
  return bucket;
}

function chain(rows: Row[]) {
  const promise = Promise.resolve(rows);
  const q = {
    where: () => q,
    orderBy: () => q,
    groupBy: () => q,
    offset: () => q,
    limit: async (n: number) => rows.slice(0, n),
    leftJoin: () => q,
    innerJoin: () => q,
    // biome-ignore lint/suspicious/noThenProperty: drizzle builders are thenable
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  };
  return q;
}

function pushRows(table: unknown, stored: Row[]) {
  const bucket = rowsFor(table);
  for (const row of stored) {
    if (!bucket.includes(row)) bucket.push(row);
  }
}

const fakeDb = {
  select: () => ({
    from: (table: unknown) => chain(rowsFor(table)),
  }),
  selectDistinct: () => ({
    from: (table: unknown) => chain(rowsFor(table)),
  }),
  insert: (table: unknown) => ({
    values: (v: Row | Row[]) => {
      const incoming = Array.isArray(v) ? v : [v];
      const stored = incoming.map((item) => {
        state.seq += 1;
        return {
          ...item,
          id: item.id ?? `row-${state.seq}`,
          createdAt: item.createdAt ?? new Date(),
          fetchedAt: item.fetchedAt ?? new Date(),
        } as Row;
      });
      const api = {
        returning: async () => {
          pushRows(table, stored);
          return stored;
        },
        onConflictDoNothing: async () => {
          pushRows(table, stored);
        },
        onConflictDoUpdate: async () => {
          if (table !== priceCache) {
            pushRows(table, stored);
            return;
          }
          const bucket = rowsFor(table);
          for (const row of stored) {
            const hit = bucket.find(
              (existing) =>
                existing.symbol === row.symbol &&
                existing.assetClass === row.assetClass,
            );
            if (hit) Object.assign(hit, row);
            else bucket.push(row);
          }
        },
        // biome-ignore lint/suspicious/noThenProperty: drizzle builders are thenable
        then: (
          onFulfilled?: (value: unknown) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) => {
          pushRows(table, stored);
          return Promise.resolve(stored).then(onFulfilled, onRejected);
        },
      };
      return api;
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
          const bucket = rowsFor(table);
          const target = bucket[0];
          if (target) Object.assign(target, patch);
          return Promise.resolve(undefined).then(onFulfilled, onRejected);
        },
      };
      return q;
    },
  }),
  delete: () => ({
    where: () => ({
      // biome-ignore lint/suspicious/noThenProperty: drizzle builders are thenable
      then: (
        onFulfilled?: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => Promise.resolve(undefined).then(onFulfilled, onRejected),
    }),
  }),
};

vi.mock("@/lib/db", () => ({
  withOwnerDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withUserDb: (_userId: string, fn: (db: unknown) => unknown) => fn(fakeDb),
  withServiceDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withServiceDbTransaction: (fn: (db: unknown) => unknown) => fn(fakeDb),
}));
vi.mock("@/lib/db/asset-class-compat", () => ({
  assetClassForDbWrite: async (_db: unknown, assetClass: string) => assetClass,
  assetClassFromDbRow: (assetClass: string) => assetClass,
}));
// The stand-in database ignores `where`, so every account would look like one.
vi.mock("@/lib/captain/reports/logbook-portemonnaie", async (original) => ({
  ...(await original<object>()),
  assertNotPortemonnaieLogbookWrite: async () => undefined,
}));
vi.mock("@/lib/db/deadlock-retry", () => ({
  withDeadlockRetry: (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/logger", () => ({
  logger: {
    warn: (event: string, fields?: Row) => {
      logs.push({ event, fields: fields ?? {} });
    },
    info: (event: string, fields?: Row) => {
      logs.push({ event, fields: fields ?? {} });
    },
    error: () => {},
  },
}));
vi.mock("@/lib/captain/fx/fx-service", () => ({
  getFxRatesToBase: async () => new Map([["EUR", 1]]),
  resolveUsdEurRateForMark: async () => state.usdEur,
  getFxRateQuote: async () => ({
    rate: state.usdEur ?? 0,
    source: state.usdEur == null ? "missing" : "ecb",
  }),
  getHistoricalFxRate: async () => 1,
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
vi.mock("@/lib/captain/budget/budget-cash-fx-snapshot", () => ({
  fxCashWalletAccountIdsForUser: async () => new Set<string>(),
}));
vi.mock("@/lib/captain/profile", () => ({
  getCaptainProfile: async () => ({
    id: "u1",
    email: "qa@example.com",
    name: "QA",
    baseCurrency: "EUR",
  }),
}));

const PROD_LATEST = {
  method: "xbt.live-ref-v1",
  last_final: {
    date: "2026-10-29",
    price_usd: 269.59373,
    method: "xbt.live-ref-v1",
  },
  live: { price_usd: 261.57 },
};

const USD_EUR = 0.92;

const { resetXbtDailyReferenceCache } = await import(
  "@/lib/captain/pricing/xbt-live-client"
);
const { createLogbookTransaction } = await import(
  "@/lib/captain/reports/logbook-transactions"
);
const { flushScheduledXbtLiveMarkRefreshes } = await import(
  "@/lib/captain/reports/logbook-transactions-write"
);
const { getFleetRows } = await import("@/lib/captain/fleet");

/** A hung xbt.live fetch must not hold the save past this. The old in-request cap was 4s. */
const SAVE_WITHOUT_XBT_MS = 500;

function openingBalanceInput() {
  return {
    accountId: "a1",
    symbol: "BTCB2",
    name: "XBT*",
    transactionType: "opening_balance" as const,
    transactionDate: "2026-10-29",
    quantity: 1,
    price: null,
    amountEur: 1,
    currency: "EUR",
    fee: 0,
    tax: 0,
    notes: "qa1 opening",
  };
}

function seedWallet() {
  state.seq = 0;
  state.buckets = new Map();
  rowsFor(accounts).push({
    id: "a1",
    userId: "u1",
    name: "QA XBT TEMP",
    accountType: "btc_wallet",
    network: "xbt",
    nativeCurrency: "EUR",
    isPortemonnaie: false,
    isActive: true,
  });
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
  logs.length = 0;
  afterTasks.length = 0;
  seedWallet();
  resetXbtDailyReferenceCache();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => state.fetchImpl(String(url))),
  );
});

describe("BLAKE2b opening balance through the logbook create path", () => {
  it("books 1 BTCB2 at 1 EUR and shows a non-zero xbt.live EUR quote on /fleet", async () => {
    const booked = await createLogbookTransaction("u1", openingBalanceInput());
    expect(booked.symbol).toBe("BTCB2");
    await flushScheduledXbtLiveMarkRefreshes();

    const rows = await getFleetRows("u1");
    const row = rows.find((entry) => entry.symbol === "BTCB2");
    expect(row).toBeTruthy();
    expect(row?.lastPrice).toBeGreaterThan(0);
    expect(row?.marketValue).toBeGreaterThan(0);
    expect(row?.priceFeedStatus).not.toBe("unresolved");
    expect(row?.marketValue).toBeCloseTo(269.59373 * USD_EUR, 2);
    expect(row?.lastPrice).toBeCloseTo(269.59373 * USD_EUR, 2);
    expect(
      logs.some(
        (entry) =>
          entry.event === "pricing.xbt_live.mark_refresh" &&
          entry.fields.trigger === "transaction_create",
      ),
    ).toBe(true);
    expect(
      logs.some(
        (entry) =>
          entry.event === "pricing.xbt_live.mark_refresh" &&
          entry.fields.trigger === "fleet_read",
      ),
    ).toBe(false);
  });

  it("returns the BTCB2 save while xbt.live is still pending, then attaches the mark", async () => {
    const gate: { release: (() => void) | null } = { release: null };
    const fastLatest = async (url: string) => {
      if (String(url).includes("/reference/latest")) {
        return new Response(JSON.stringify(PROD_LATEST), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({ method: "xbt.live-ref-v1", data: [] }),
        { status: 200 },
      );
    };
    state.fetchImpl = async (url) => {
      if (String(url).includes("/reference/latest")) {
        return new Promise((resolve) => {
          gate.release = () =>
            resolve(
              new Response(JSON.stringify(PROD_LATEST), {
                status: 200,
                headers: { "content-type": "application/json" },
              }),
            );
        });
      }
      return fastLatest(url);
    };
    vi.stubEnv("NODE_ENV", "production");
    try {
      const started = performance.now();
      const raced = await Promise.race([
        createLogbookTransaction("u1", openingBalanceInput()).then((row) => ({
          kind: "saved" as const,
          row,
        })),
        new Promise<{ kind: "blocked" }>((resolve) => {
          setTimeout(() => resolve({ kind: "blocked" }), SAVE_WITHOUT_XBT_MS);
        }),
      ]);
      const elapsed = performance.now() - started;
      expect(raced.kind).toBe("saved");
      if (raced.kind !== "saved") return;
      expect(raced.row.symbol).toBe("BTCB2");
      expect(elapsed).toBeLessThan(SAVE_WITHOUT_XBT_MS);
      expect(afterTasks).toHaveLength(1);
      expect(rowsFor(priceCache).some((row) => row.symbol === "BTCB2")).toBe(
        false,
      );

      const mark = Promise.resolve(afterTasks[0]?.());
      await vi.waitFor(() => {
        expect(gate.release).not.toBeNull();
      });
      gate.release?.();
      await mark;
      state.fetchImpl = fastLatest;

      const rows = await getFleetRows("u1");
      const row = rows.find((entry) => entry.symbol === "BTCB2");
      expect(row?.lastPrice).toBeCloseTo(269.59373 * USD_EUR, 2);
      expect(row?.marketValue).toBeCloseTo(269.59373 * USD_EUR, 2);
      expect(
        logs.some(
          (entry) =>
            entry.event === "pricing.xbt_live.mark_refresh" &&
            entry.fields.trigger === "transaction_create",
        ),
      ).toBe(true);
      expect(
        logs.some(
          (entry) =>
            entry.event === "pricing.xbt_live.mark_refresh" &&
            entry.fields.trigger === "fleet_read",
        ),
      ).toBe(false);
    } finally {
      state.fetchImpl = fastLatest;
      gate.release?.();
      vi.unstubAllEnvs();
      await flushScheduledXbtLiveMarkRefreshes();
    }
  });

  it("refreshes a missing XBT* mark when /fleet is read", async () => {
    rowsFor(holdings).push({
      id: "h1",
      userId: "u1",
      accountId: "a1",
      symbol: "BTCB2",
      name: "XBT*",
      accountName: "QA XBT TEMP",
      accountType: "btc_wallet",
      institutionName: null,
      ownerLabel: null,
      assetClass: "bitcoin",
      currency: "EUR",
      quantity: "1",
      avgCost: "1",
      costBasis: "1.00",
      costBasisBase: "1.00",
      lastPriceNative: "0",
      lastPrice: "0",
      marketValue: "0",
      unrealizedPnl: null,
      unrealizedPct: null,
      weightPct: null,
      priceUpdatedAt: null,
    });

    const rows = await getFleetRows("u1");
    const row = rows.find((entry) => entry.symbol === "BTCB2");
    expect(row?.lastPrice).toBeGreaterThan(0);
    expect(row?.marketValue).toBeCloseTo(269.59373 * USD_EUR, 2);
    expect(row?.priceFeedStatus).not.toBe("unresolved");
    expect(
      logs.some(
        (entry) =>
          entry.event === "pricing.xbt_live.mark_refresh" &&
          entry.fields.trigger === "fleet_read",
      ),
    ).toBe(true);
  });
});
