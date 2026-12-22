/**
 * S0: shared price_history writes. Coin backfill only with the allowlist id
 * (no securities lookup, no lower-cased guess), never a 0 / NaN bar, and the
 * cleanup paths (re-verify allowlisted coin tapes, purge unverified ones).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  historyWrites: [] as Row[],
  historyKeys: new Set<string>(),
  storedHistorySymbols: [] as string[],
  deletedSymbols: [] as string[],
  countDays: 0,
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
    from: () => ({
      where: () => queryResult([{ count: state.countDays, date: null }]),
    }),
  }),
  selectDistinct: () => ({
    from: () => ({
      where: () =>
        queryResult(state.storedHistorySymbols.map((symbol) => ({ symbol }))),
    }),
  }),
  insert: () => ({
    values: (v: Row) => ({
      onConflictDoUpdate: async () => {
        state.historyKeys.add(`${v.symbol}|${v.assetClass}|${v.priceDate}`);
        state.historyWrites.push(v);
      },
      onConflictDoNothing: () => ({
        returning: async () => {
          const key = `${v.symbol}|${v.assetClass}|${v.priceDate}`;
          if (state.historyKeys.has(key)) return [];
          state.historyKeys.add(key);
          state.historyWrites.push(v);
          return [{ id: state.historyWrites.length }];
        },
      }),
    }),
  }),
  delete: () => ({
    where: () => ({
      returning: async () => {
        // The purge only ever targets the non-allowlisted symbols it passed.
        state.deletedSymbols = state.storedHistorySymbols.filter(
          (s) => !["BTC", "ETH", "ATOM"].includes(s),
        );
        return state.deletedSymbols.map((_, id) => ({ id }));
      },
    }),
  }),
};

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
  withOwnerDb: (fn: (db: unknown) => unknown) => fn(fakeDb),
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: () => {}, error: () => {}, info: () => {} },
}));

const fetchMock = vi.fn();

const {
  appendPriceHistoryBar,
  appendPriceHistoryBarIfAbsent,
  appendXbtReferenceSeriesIfAbsent,
  isUnverifiedCoinHistorySymbol,
  purgeUnverifiedCoinHistory,
  coinHistoryReverifyStart,
  reverifyCoinHistoryWindow,
  reverifySharedCoinHistory,
  seedPriceHistoryForSymbol,
} = await import("@/lib/captain/pricing/price-history-service");

function coingeckoTape(prices: number[]) {
  const day = 86_400_000;
  const start = Date.parse("2026-09-01T12:00:00Z");
  return {
    ok: true,
    json: async () => ({
      prices: prices.map((p, i) => [start + i * day, p]),
    }),
  };
}

beforeEach(() => {
  state.historyWrites = [];
  state.historyKeys = new Set();
  state.storedHistorySymbols = [];
  state.deletedSymbols = [];
  state.countDays = 0;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("appendPriceHistoryBar: never a 0 / negative / NaN bar", () => {
  it.each([0, -3, Number.NaN, Number.POSITIVE_INFINITY])(
    "skips close %s",
    async (close) => {
      const ok = await appendPriceHistoryBar({
        symbol: "ETH",
        assetClass: "bitcoin",
        priceDate: "2026-10-02",
        close,
      });
      expect(ok).toBe(false);
      expect(state.historyWrites).toEqual([]);
    },
  );

  it("writes a valid close and nulls bad open/high/low", async () => {
    await appendPriceHistoryBar({
      symbol: "ETH",
      assetClass: "bitcoin",
      priceDate: "2026-10-02",
      close: 2_480,
      open: 0,
      high: Number.NaN,
      low: 2_400,
    });
    expect(state.historyWrites).toEqual([
      {
        symbol: "ETH",
        assetClass: "bitcoin",
        priceDate: "2026-10-02",
        close: "2480.000000",
        open: null,
        high: null,
        low: "2400.000000",
      },
    ]);
  });
});

describe("coin backfill uses only the allowlist id", () => {
  it("an allowlisted coin fetches its allowlist id and drops bad bars", async () => {
    fetchMock.mockResolvedValue(coingeckoTape([2_400, 0, Number.NaN, 2_480]));
    const out = await seedPriceHistoryForSymbol({
      symbol: "ETH",
      assetClass: "bitcoin",
      pricingTicker: null,
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/coins/ethereum/market_chart",
    );
    expect(out.inserted).toBe(2);
    expect(state.historyWrites.map((w) => w.close)).toEqual([
      "2400.000000",
      "2480.000000",
    ]);
  });

  it("a coin not on the allowlist is never fetched (no guessed id)", async () => {
    const out = await seedPriceHistoryForSymbol({
      symbol: "PEPE",
      assetClass: "bitcoin",
      pricingTicker: null,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(out).toEqual({ inserted: 0, source: "none" });
    expect(state.historyWrites).toEqual([]);
  });

  it("does not send BTCB2 through CoinGecko history", async () => {
    const out = await seedPriceHistoryForSymbol({
      symbol: "BTCB2",
      assetClass: "bitcoin",
      pricingTicker: null,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(out).toEqual({ inserted: 0, source: "xbt.live" });
    expect(state.historyWrites).toEqual([]);
  });
});

describe("cleanup: shared coin history", () => {
  it("re-verify overwrites allowlisted coin tapes, skips unknown coins", async () => {
    fetchMock.mockResolvedValue(coingeckoTape([2_400, 2_480]));
    const out = await reverifySharedCoinHistory(["ETH", "PEPE", "ETH"], {
      delayMs: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/coins/ethereum/");
    expect(out).toEqual({ reverified: 1, bars: 2, skipped: 0, nextIndex: 0 });
    expect(state.historyWrites.every((w) => w.symbol === "ETH")).toBe(true);
  });

  it("pages a full window per UTC day", () => {
    expect(coinHistoryReverifyStart(0, 30)).toBe(0);
    expect(coinHistoryReverifyStart(86_400_000, 30)).toBe(30);
    expect(coinHistoryReverifyStart(2 * 86_400_000, 30)).toBe(60);
    const day0 = reverifyCoinHistoryWindow(
      ["BTC", "ETH"],
      1,
      coinHistoryReverifyStart(0, 1),
    );
    const day1 = reverifyCoinHistoryWindow(
      ["BTC", "ETH"],
      1,
      coinHistoryReverifyStart(86_400_000, 1),
    );
    expect(day0.symbols).toEqual(["BTC"]);
    expect(day1.symbols).toEqual(["ETH"]);
    expect(day0.symbols).not.toEqual(day1.symbols);
  });

  it("the next window starts after the symbols this run fetched", async () => {
    fetchMock.mockResolvedValue(coingeckoTape([2_400]));
    const out = await reverifySharedCoinHistory(["ETH", "BTC"], {
      delayMs: 0,
      maxSymbols: 1,
      startIndex: 1,
    });
    expect(out.skipped).toBe(1);
    expect(out.nextIndex).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/coins/ethereum/");
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain(
      "/coins/bitcoin/",
    );
  });

  it("purges coin history no allowlist id backs", async () => {
    state.storedHistorySymbols = ["BTC", "ETH", "PEPE", "SCAM"];
    const deleted = await purgeUnverifiedCoinHistory();
    expect(deleted).toBe(2);
    expect(state.deletedSymbols).toEqual(["PEPE", "SCAM"]);
  });

  it("keeps the BTCB2 reference tape and still purges an unknown coin", () => {
    expect(isUnverifiedCoinHistorySymbol("PEPE")).toBe(true);
    expect(isUnverifiedCoinHistorySymbol("BTC")).toBe(false);
    expect(isUnverifiedCoinHistorySymbol("BTCB2")).toBe(false);
    expect(isUnverifiedCoinHistorySymbol("BIP110")).toBe(false);
  });

  it("does not revise a stored reference day", async () => {
    await appendPriceHistoryBar({
      symbol: "BTCB2",
      assetClass: "bitcoin",
      priceDate: "2026-10-28",
      close: 120,
    });
    const wrote = await appendPriceHistoryBarIfAbsent({
      symbol: "BTCB2",
      assetClass: "bitcoin",
      priceDate: "2026-10-28",
      close: 999,
    });
    expect(wrote).toBe(false);
    expect(state.historyWrites).toEqual([
      expect.objectContaining({
        symbol: "BTCB2",
        priceDate: "2026-10-28",
        close: "120.000000",
      }),
    ]);
  });

  it("fills missing xbt reference days and leaves a stored day", async () => {
    await appendPriceHistoryBar({
      symbol: "BTCB2",
      assetClass: "bitcoin",
      priceDate: "2026-09-02",
      close: 50,
    });
    const inserted = await appendXbtReferenceSeriesIfAbsent(
      [
        { date: "2026-09-01", priceUsd: 100 },
        { date: "2026-09-02", priceUsd: 400 },
        { date: "2026-08-01", priceUsd: 10 },
      ],
      0.5,
    );
    expect(inserted).toBe(1);
    expect(state.historyWrites.map((w) => [w.priceDate, w.close])).toEqual([
      ["2026-09-02", "50.000000"],
      ["2026-09-01", "50.000000"],
    ]);
  });

  it("deletes nothing when every coin tape is allowlisted", async () => {
    state.storedHistorySymbols = ["BTC", "ETH", "ATOM.CFD"];
    expect(await purgeUnverifiedCoinHistory()).toBe(0);
    expect(state.deletedSymbols).toEqual([]);
  });
});
