/**
 * E4a / 2e (S0): static FX fallbacks were saved as today's fresh rate, and the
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

describe("BTC fallback (CoinGecko down)", () => {
  it("returns €95,000 labelled fallback + stale, and never saves it", async () => {
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("BTC", "EUR");
    expect(q.rate).toBe(95_000);
    // Before: source "coingecko", stale unset, row saved as today's rate.
    expect(q.source).toBe("fallback");
    expect(q.stale).toBe(true);
    expect(state.inserts).toEqual([]);
    // BTC-base net worth from €100k EUR holdings: fallback vs market (−22%).
    const eurToBtc = await fx.getFxRateQuote("EUR", "BTC");
    expect(eurToBtc.source).toBe("fallback");
    expect(eurToBtc.stale).toBe(true);
    expect(
      (100_000 * eurToBtc.rate) / (100_000 / MARKET.btcEur) - 1,
    ).toBeCloseTo(-0.2234, 3);
  });

  it("a memory hit keeps the stale flag and the fallback label", async () => {
    const fx = await loadFx();
    await fx.getFxRateQuote("BTC", "EUR");
    const again = await fx.getFxRateQuote("BTC", "EUR");
    expect(again.source).toBe("fallback");
    expect(again.stale).toBe(true);
  });

  it("the scheduled refresh does not save BTC fallbacks or their crosses", async () => {
    const fx = await loadFx();
    const n = await fx.refreshFxRates([
      { from: "BTC", to: "EUR" },
      { from: "EUR", to: "BTC" },
      { from: "USD", to: "BTC" },
      { from: "CHF", to: "BTC" },
    ]);
    expect(n).toBe(0);
    expect(state.inserts).toEqual([]);
  });

  it("a BTC cross with a static fiat leg is a fallback, not coingecko", async () => {
    state.btcEur = MARKET.btcEur;
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("BTC", "USD");
    expect(q.source).toBe("fallback");
    expect(q.stale).toBe(true);
    expect(state.inserts).toEqual([]);
  });

  it("a BTC cross with a fresh stored fiat leg is real and saved", async () => {
    state.btcEur = MARKET.btcEur;
    state.rows.push({
      fromCurrency: "USD",
      toCurrency: "EUR",
      rate: MARKET.usdEur.toFixed(6),
      asOfDate: todayBerlin(),
      source: "polygon",
      fetchedAt: new Date(),
    });
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("BTC", "USD");
    expect(q.source).toBe("coingecko");
    expect(q.stale).toBe(false);
    expect(q.rate).toBeCloseTo(
      MARKET.btcEur / Number(MARKET.usdEur.toFixed(6)),
      2,
    );
    expect(state.inserts).toHaveLength(1);
  });

  it("a BTC cross takes the keyless Yahoo fiat leg and is real", async () => {
    state.btcEur = MARKET.btcEur;
    state.yahoo.set("USD:EUR", MARKET.usdEur);
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "BTC");
    expect(q.source).toBe("coingecko");
    expect(q.rate).toBeCloseTo(MARKET.usdEur / MARKET.btcEur, 12);
  });

  it("getFxMetadata reports stale for a BTC-base book (freshness marker)", async () => {
    const fx = await loadFx();
    const meta = await fx.getFxMetadata("BTC");
    expect(meta.stale).toBe(true);
    expect(meta.rates.find((r) => r.fromCurrency === "EUR")?.source).toBe(
      "fallback",
    );
  });
});

describe("old rows saved from a fallback are read as stale", () => {
  const legacyBtc = () => ({
    fromCurrency: "BTC",
    toCurrency: "EUR",
    rate: "95000.000000",
    asOfDate: todayBerlin(),
    source: "coingecko",
    fetchedAt: new Date(),
  });

  it("a fresh-looking €95,000 'coingecko' row is refetched when CoinGecko is up", async () => {
    state.rows.push(legacyBtc());
    state.btcEur = MARKET.btcEur;
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("BTC", "EUR");
    // Before: 95,000 served as fresh for up to 6 h.
    expect(q.rate).toBe(MARKET.btcEur);
    expect(q.source).toBe("coingecko");
    expect(q.stale).toBe(false);
  });

  it("with CoinGecko still down, the old real rate behind it wins (stale)", async () => {
    state.rows.push({
      fromCurrency: "BTC",
      toCurrency: "EUR",
      rate: "73500.000000",
      asOfDate: "2026-09-30",
      source: "coingecko",
      fetchedAt: new Date(Date.now() - 86_400_000),
    });
    state.rows.push(legacyBtc());
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("BTC", "EUR");
    expect(q.rate).toBe(73_500);
    expect(q.stale).toBe(true);
    expect(q.source).toBe("coingecko");
  });

  it("with nothing better, the legacy value is labelled fallback and stale", async () => {
    state.rows.push(legacyBtc());
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("BTC", "EUR");
    expect(q.rate).toBe(95_000);
    expect(q.source).toBe("fallback");
    expect(q.stale).toBe(true);
  });

  it("a fiat row with source 'fallback' is stale on read", async () => {
    state.rows.push({
      fromCurrency: "USD",
      toCurrency: "EUR",
      rate: "0.920000",
      asOfDate: todayBerlin(),
      source: "fallback",
      fetchedAt: new Date(),
    });
    state.polygon.set("USD:EUR", MARKET.usdEur);
    const fx = await loadFx();
    const q = await fx.getFxRateQuote("USD", "EUR");
    expect(q.rate).toBeCloseTo(MARKET.usdEur, 6);
    expect(q.source).toBe("polygon");
  });

  it("isFallbackFxRow flags fallback values and sources only", async () => {
    const fx = await loadFx();
    expect(
      fx.isFallbackFxRow({
        fromCurrency: "BTC",
        toCurrency: "EUR",
        rate: 95_000,
        source: "coingecko",
      }),
    ).toBe(true);
    expect(
      fx.isFallbackFxRow({
        fromCurrency: "BTC",
        toCurrency: "EUR",
        rate: 73_776,
        source: "coingecko",
      }),
    ).toBe(false);
    expect(
      fx.isFallbackFxRow({
        fromCurrency: "USD",
        toCurrency: "EUR",
        rate: 0.8855,
        source: "fallback",
      }),
    ).toBe(true);
  });
});

describe("historical persist path", () => {
  it("throws on a static fallback instead of booking 0.92 or 95_000", async () => {
    const fx = await loadFx();
    await expect(
      fx.getHistoricalFxRate("USD", "EUR", todayBerlin()),
    ).rejects.toMatchObject({ name: "FxRateMissingError" });
    await expect(
      fx.getHistoricalFxRate("BTC", "EUR", todayBerlin()),
    ).rejects.toMatchObject({ name: "FxRateMissingError" });
    const looked = await fx.prefetchHistoricalFxRates(
      [{ currency: "USD", date: todayBerlin() }],
      "EUR",
    );
    await expect(looked("USD", "EUR", todayBerlin())).rejects.toMatchObject({
      name: "FxRateMissingError",
    });
  });
});
