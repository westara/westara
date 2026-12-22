/**
 * ECB reference rate path. E4a / 2e (S0): static FX fallbacks were saved as today's fresh rate, and the
 * €95,000 BTC fallback was labelled "coingecko". Drives the real fx-service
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
  ecb: (async () => null) as (
    from: string,
    to: string,
  ) => Promise<{ rate: number; asOfDate: string } | null>,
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
  fetchEcbReferenceRate: async (from: string, to: string) =>
    state.ecb(from, to),
}));
vi.mock("@/lib/captain/fx/fx-yahoo", () => ({
  fetchYahooFxPair: async (from: string, to: string) =>
    state.yahoo.get(`${from}:${to}`) ?? null,
}));

function todayBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

async function loadFx() {
  vi.resetModules();
  return import("@/lib/captain/fx/fx-service");
}

beforeEach(() => {
  state.rows = [];
  state.inserts = [];
  state.btcEur = null;
  state.polygon = new Map();
  state.yahoo = new Map();
  state.ecb = async () => null;
});

describe("ECB reference rate (live providers missed)", () => {
  it("returns ecb_reference with its observation date, stale, never saved", async () => {
    state.ecb = async () => ({ rate: 0.85, asOfDate: "2026-12-17" });
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    expect(q.source).toBe("ecb_reference");
    expect(q.asOfDate).toBe("2026-12-17");
    expect(q.rate).toBe(0.85);
    expect(q.stale).toBe(true);
    expect(state.inserts).toEqual([]);
    // A memory hit keeps the label and observation date.
    const again = await fx.getFxRateQuote("USD", "EUR");
    expect(again.source).toBe("ecb_reference");
    expect(again.asOfDate).toBe("2026-12-17");
  });

  it("is not a live mark rate, not bookable, not a trade-date rate", async () => {
    state.ecb = async () => ({ rate: 0.85, asOfDate: "2026-12-17" });
    const fx = await loadFx();
    expect(await fx.resolveUsdEurRateForMark()).toBeNull();
    await expect(
      fx.getHistoricalFxRate("USD", "EUR", todayBerlin()),
    ).rejects.toMatchObject({ code: "FX_RATE_MISSING" });
    const bookable = await fx.getFxRatesToBase(["USD"], "EUR", undefined, {
      bookableOnly: true,
    });
    expect(bookable.has("USD")).toBe(false);
    const display = await fx.getFxRatesToBase(["USD"], "EUR");
    expect(display.get("USD")).toBe(0.85);
  });

  it("the scheduled refresh never persists it", async () => {
    state.ecb = async () => ({ rate: 0.85, asOfDate: "2026-12-17" });
    const fx = await loadFx();
    expect(await fx.refreshFxRates([{ from: "USD" }])).toBe(0);
    expect(state.inserts).toEqual([]);
  });

  it("a live provider still wins over ECB", async () => {
    state.yahoo.set("USD:EUR", 0.9);
    state.ecb = async () => ({ rate: 0.85, asOfDate: "2026-12-17" });
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    expect(q.source).toBe("yahoo_fx");
    expect(q.rate).toBe(0.9);
  });

  it("ECB down → static fallback labelled fallback, stale, not saved", async () => {
    state.ecb = async () => null;
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    expect(q.source).toBe("fallback");
    expect(q.stale).toBe(true);
    expect(state.inserts).toEqual([]);
  });

  it("a same-day stored live row is kept over an older ECB observation", async () => {
    state.rows.push({
      fromCurrency: "USD",
      toCurrency: "EUR",
      rate: "0.870000",
      asOfDate: todayBerlin(),
      source: "yahoo_fx",
      fetchedAt: new Date(Date.now() - 10 * 3_600_000),
    });
    state.ecb = async () => ({ rate: 0.85, asOfDate: "2026-12-17" });
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    expect(q.source).toBe("yahoo_fx");
    expect(q.stale).toBe(true);
  });

  it("BTC is never priced from ECB", async () => {
    state.ecb = async () => ({ rate: 0.85, asOfDate: "2026-12-17" });
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("BTC", "EUR");
    expect(q.source).toBe("fallback");
  });
});
