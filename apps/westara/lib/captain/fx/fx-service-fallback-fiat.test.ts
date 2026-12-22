/**
 * Quality gate on #31, residual 2 (S0): the built-in fiat fallback rates
 * (USD 0.92, CAD 0.68) counted as real FX: saved as today's rate, then served
 * fresh (memory hits even dropped the "fallback" label). Drives the real fx-service
 * with an in-memory fx_rates table and mocked providers. Market reference:
 * 1 Oct 2026 ~10:40 CEST, EURUSD 1.1294, BTC €73,776, CAD→EUR 0.621.
 */
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type FxRow = {
  fromCurrency: string;
  toCurrency: string;
  rate: string;
  asOfDate: string;
  source: string;
  fetchedAt: Date;
};

const state = vi.hoisted(() => ({
  rows: [] as FxRow[],
  inserts: [] as FxRow[],
  btcEur: null as number | null,
  polygon: new Map<string, number>(),
  yahoo: new Map<string, number>(),
}));

const dialect = new PgDialect();

const fakeDb = {
  select: () => ({
    from: () => ({
      where: (expr: Parameters<PgDialect["sqlToQuery"]>[0]) => {
        // eq(from), eq(to), lte(asOfDate) → params [from, to, asOfDate]
        const [from, to, asOf] = dialect.sqlToQuery(expr).params as string[];
        const matching = state.rows
          .filter(
            (r) =>
              r.fromCurrency === from &&
              r.toCurrency === to &&
              r.asOfDate <= asOf,
          )
          .sort(
            (a, b) =>
              b.asOfDate.localeCompare(a.asOfDate) ||
              b.fetchedAt.getTime() - a.fetchedAt.getTime(),
          );
        return {
          orderBy: () => ({
            limit: async (n: number) => matching.slice(0, n),
          }),
        };
      },
    }),
  }),
  insert: () => ({
    values: (v: FxRow) => ({
      onConflictDoUpdate: async () => {
        state.inserts.push(v);
        state.rows.push(v);
      },
    }),
  }),
};

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withOwnerDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
}));
vi.mock("@/lib/captain/pricing/pricing-credentials", () => ({
  resolvePricingCredentials: async () => ({
    polygonApiKey: state.polygon.size ? "pk" : null,
    finnhubApiKey: null,
    coingeckoApiKey: null,
    alphaVantageApiKey: null,
  }),
}));
vi.mock("@/lib/captain/fx/fx-coingecko", () => ({
  fetchBtcPriceInEur: async () => state.btcEur,
}));
vi.mock("@/lib/captain/fx/fx-polygon", () => ({
  fetchPolygonFxPair: async (from: string, to: string) =>
    state.polygon.get(`${from}:${to}`) ?? null,
}));
vi.mock("@/lib/captain/fx/fx-ecb", () => ({
  fetchEcbReferenceRate: async () => null,
}));
vi.mock("@/lib/captain/fx/fx-yahoo", () => ({
  fetchYahooFxPair: async (from: string, to: string) =>
    state.yahoo.get(`${from}:${to}`) ?? null,
}));

const MARKET = { usdEur: 1 / 1.1294, cadEur: 0.621, btcEur: 73_776 };

function todayBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

async function loadFx() {
  // Fresh module per test: the in-process memory cache starts empty.
  vi.resetModules();
  return import("@/lib/captain/fx/fx-service");
}

beforeEach(() => {
  state.rows = [];
  state.inserts = [];
  state.btcEur = null;
  state.polygon = new Map();
  state.yahoo = new Map();
});

function row(
  from: string,
  rate: number,
  source: string,
  asOfDate: string,
  fetchedAt = new Date(),
): FxRow {
  return {
    fromCurrency: from,
    toCurrency: "EUR",
    rate: String(rate),
    asOfDate,
    source,
    fetchedAt,
  };
}

function yesterdayBerlin(): string {
  const d = new Date(`${todayBerlin()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

describe("fiat fallback (no provider answered)", () => {
  it.each([
    ["USD", 0.92, MARKET.usdEur, 0.0398],
    ["CAD", 0.68, MARKET.cadEur, 0.095],
  ])(
    "%s→EUR %s is labelled fallback + stale and never saved",
    async (ccy, fallback, real, error) => {
      const fx = await loadFx();
      const q = await fx.getFxRateQuote(ccy, "EUR");
      expect(q.rate).toBe(fallback);
      expect(q.source).toBe("fallback");
      expect(q.stale).toBe(true);
      // Before: upserted as today's rate and served fresh for 24 h.
      expect(state.inserts).toEqual([]);
      expect(fallback / real - 1).toBeCloseTo(error, 2);
    },
  );

  it("a memory hit keeps the fallback label and stale flag", async () => {
    const fx = await loadFx();
    await fx.getFxRateQuote("USD", "EUR");
    const again = await fx.getFxRateQuote("USD", "EUR");
    // Before: source "memory", no stale flag — indistinguishable from real FX.
    expect(again.source).toBe("fallback");
    expect(again.stale).toBe(true);
  });

  it("the scheduled refresh does not save fallbacks", async () => {
    const fx = await loadFx();
    const n = await fx.refreshFxRates([
      { from: "USD", to: "EUR" },
      { from: "CAD", to: "EUR" },
    ]);
    expect(n).toBe(0);
    expect(state.inserts).toEqual([]);
  });

  it("getFxMetadata reports stale for an EUR-base book", async () => {
    state.btcEur = MARKET.btcEur;
    const fx = await loadFx();
    const meta = await fx.getFxMetadata("EUR");
    expect(meta.stale).toBe(true);
  });

  it("an older real rate beats the fallback (stale, real source)", async () => {
    state.rows = [
      row(
        "USD",
        0.8861,
        "polygon",
        yesterdayBerlin(),
        new Date(Date.now() - 30 * 3_600_000),
      ),
    ];
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    expect(q.rate).toBe(0.8861);
    expect(q.source).toBe("polygon");
    expect(q.stale).toBe(true);
    expect(state.inserts).toEqual([]);
  });
});

describe("fallback rows already saved by the old code", () => {
  it("today's 'fallback' row is refetched when a provider answers", async () => {
    state.rows = [row("USD", 0.92, "fallback", todayBerlin())];
    state.yahoo.set("USD:EUR", MARKET.usdEur);
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    // Before: the 0.92 row was a fresh DB hit for the rest of the day.
    expect(q.rate).toBeCloseTo(MARKET.usdEur, 9);
    expect(q.source).toBe("yahoo_fx");
    expect(state.inserts).toHaveLength(1);
  });

  it("with no provider, today's 'fallback' row is served stale + labelled", async () => {
    state.rows = [row("USD", 0.92, "fallback", todayBerlin())];
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    expect(q.source).toBe("fallback");
    expect(q.stale).toBe(true);
    const again = await fx.getFxRateQuote("USD", "EUR");
    expect(again.source).toBe("fallback");
    expect(again.stale).toBe(true);
  });
});

describe("keyless real FX (Yahoo) before the static fallback", () => {
  it("USD→EUR without keys is the real Yahoo rate, saved and fresh", async () => {
    state.yahoo.set("USD:EUR", MARKET.usdEur);
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    // Before: 0.92 static fallback (+3.98%) whenever Polygon / AV had no key.
    expect(q.rate).toBeCloseTo(MARKET.usdEur, 9);
    expect(q.source).toBe("yahoo_fx");
    expect(q.stale).toBeFalsy();
    expect(state.inserts).toHaveLength(1);
    expect(state.inserts[0]?.source).toBe("yahoo_fx");
  });

  it("CAD→EUR without keys is the real rate, not 0.68 (+9.5%)", async () => {
    state.yahoo.set("CAD:EUR", MARKET.cadEur);
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("CAD", "EUR");
    expect(q.rate).toBeCloseTo(MARKET.cadEur, 9);
    expect(q.stale).toBeFalsy();
  });

  it("a keyed provider still wins over Yahoo", async () => {
    state.polygon.set("USD:EUR", 0.8861);
    state.yahoo.set("USD:EUR", MARKET.usdEur);
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    expect(q.source).toBe("polygon");
    expect(q.rate).toBe(0.8861);
  });
});
