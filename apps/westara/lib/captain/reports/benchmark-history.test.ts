import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  BenchmarkBar,
  BenchmarkIndexId,
} from "@/lib/captain/reports/benchmark-shared";

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  append: vi.fn(),
  fetchHistory: vi.fn(),
  seed: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/lib/db", () => ({ withServiceDb: vi.fn() }));
vi.mock("@/lib/logger", () => ({
  logger: { info: mocks.info, warn: mocks.warn },
}));
vi.mock("@/lib/captain/pricing/pricing-credentials", () => ({
  resolvePricingCredentials: async () => ({}),
}));
vi.mock("@/lib/captain/pricing/price-history-service", () => ({
  appendPriceHistoryBarIfAbsent: mocks.append,
  fetchStockDailyHistory: mocks.fetchHistory,
  seedPriceHistoryForSymbol: mocks.seed,
}));

const TODAY = "2026-12-28";

/** `count` daily closes, the newest on `last`. */
function tape(last: string, count: number): BenchmarkBar[] {
  const end = Date.parse(`${last}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) => ({
    date: new Date(end - (count - 1 - index) * 86_400_000)
      .toISOString()
      .slice(0, 10),
    close: 100,
  }));
}

/** Only MSCI World is stale; the other two are up to date. */
function barsWith(
  msciWorld: BenchmarkBar[],
): Record<BenchmarkIndexId, BenchmarkBar[]> {
  const fresh = tape("2026-12-25", 500);
  return { msciWorld, sp500: fresh, dax: fresh };
}

/** Schedule, then run what was handed to `after()`. */
async function refresh(bars: Record<BenchmarkIndexId, BenchmarkBar[]>) {
  // A fresh module per test: the retry cooldown lives in the module.
  vi.resetModules();
  const { scheduleBenchmarkHistoryRefresh } = await import(
    "@/lib/captain/reports/benchmark-history"
  );
  const scheduled = scheduleBenchmarkHistoryRefresh(bars, TODAY);
  await mocks.after.mock.calls[0]?.[0]?.();
  return scheduled;
}

describe("scheduleBenchmarkHistoryRefresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.append.mockResolvedValue(true);
  });

  it("fills the gap from the newest stored close, stale index only", async () => {
    mocks.fetchHistory.mockResolvedValue({
      bars: tape("2026-12-28", 54),
      source: "yfinance",
    });
    expect(await refresh(barsWith(tape("2026-11-05", 500)))).toEqual([
      "msciWorld",
    ]);
    // 53 calendar days back to 05.11., and one to spare.
    expect(mocks.fetchHistory.mock.calls[0]?.[3]).toBe(54);
    const dates = mocks.append.mock.calls.map(([bar]) => bar.priceDate);
    expect(dates[0]).toBe("2026-11-06");
    expect(dates.at(-1)).toBe("2026-12-28");
    expect(mocks.warn).not.toHaveBeenCalled();
  });

  it("warns when the vendor has nothing newer, and writes nothing", async () => {
    mocks.fetchHistory.mockResolvedValue({ bars: [], source: "none" });
    await refresh(barsWith(tape("2026-11-05", 500)));
    expect(mocks.append).not.toHaveBeenCalled();
    expect(mocks.warn).toHaveBeenCalledWith(
      "reports.benchmark.history_refresh_empty",
      expect.objectContaining({ symbol: "EUNL.DE", inserted: 0 }),
    );
  });

  it("survives a vendor error", async () => {
    mocks.fetchHistory.mockRejectedValue(new Error("timeout"));
    await expect(
      refresh(barsWith(tape("2026-11-05", 500))),
    ).resolves.toBeDefined();
    expect(mocks.warn).toHaveBeenCalledWith(
      "reports.benchmark.history_refresh_failed",
      expect.objectContaining({ error: "timeout" }),
    );
  });

  it("still catches up when a price break cut a full tape short", async () => {
    mocks.seed.mockResolvedValue({ inserted: 0, source: "cache" });
    mocks.fetchHistory.mockResolvedValue({
      bars: tape("2026-12-28", 54),
      source: "yfinance",
    });
    await refresh(barsWith(tape("2026-11-05", 120)));
    expect(mocks.seed).toHaveBeenCalledOnce();
    expect(mocks.append).toHaveBeenCalled();
  });
});
