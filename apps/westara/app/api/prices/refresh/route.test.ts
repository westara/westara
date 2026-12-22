import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/cron/cron-run-audit", () => ({
  recordCronRun: vi.fn(),
}));

vi.mock("@/lib/cron/cron-failure-alert", () => ({
  notifyCronFailure: vi.fn(),
}));

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

vi.mock("@/lib/captain/pricing/price-service", async () => {
  const { parseCronFanOutSearchParams } = await import(
    "@/lib/cron/cron-fan-out-shared"
  );
  return {
    PRICE_REFRESH_USER_APPLY_ERROR_PREFIX: "user_apply:",
    getNewestPriceCacheFetchedAt: vi.fn(),
    refreshAllFleetPrices: vi.fn(),
    refreshFleetPrices: vi.fn(),
    parsePriceRefreshFanOut: (request: Request) =>
      parseCronFanOutSearchParams(new URL(request.url).searchParams),
  };
});

import {
  getNewestPriceCacheFetchedAt,
  refreshAllFleetPrices,
} from "@/lib/captain/pricing/price-service";
import { recordCronRun } from "@/lib/cron/cron-run-audit";

import { GET } from "./route";

const SECRET = "cron-test-secret";

function cronGet(path: string): Promise<Response> {
  return GET(
    new Request(`http://localhost${path}`, {
      headers: { authorization: `Bearer ${SECRET}` },
    }),
  );
}

describe("GET /api/prices/refresh cron", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = SECRET;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.mocked(recordCronRun).mockReset();
    vi.mocked(recordCronRun).mockResolvedValue(undefined);
    vi.mocked(getNewestPriceCacheFetchedAt).mockReset();
    vi.mocked(refreshAllFleetPrices).mockReset();
    vi.mocked(refreshAllFleetPrices).mockResolvedValue({
      results: [],
      fanOut: {
        shard: 0,
        shards: 4,
        usersTotal: 0,
        usersInShard: 0,
        usersProcessed: 0,
        incomplete: false,
        nextCursor: null,
        cacheRefreshed: false,
      },
      cacheMs: 0,
      applyMs: 0,
      cache: {
        keys: 0,
        fetched: 0,
        cached: 0,
        failed: 0,
        failedSymbols: [],
        failedSymbolsTruncated: false,
      },
    });
  });

  it("off-hours skip does not read price_cache or record a cron run", async () => {
    vi.setSystemTime(new Date("2026-08-08T21:30:00.000Z")); // 23:30 CEST, not a check hour

    const res = await cronGet("/api/prices/refresh?shard=0&shards=4");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.skipped).toBe(true);
    expect(body.ok).toBe(true);
    expect(getNewestPriceCacheFetchedAt).not.toHaveBeenCalled();
    expect(refreshAllFleetPrices).not.toHaveBeenCalled();
    expect(recordCronRun).not.toHaveBeenCalled();
  });

  it("off-hours check with a fresh cache skips without an audit row", async () => {
    const now = new Date("2026-08-08T22:00:00.000Z"); // 00:00 CEST Sunday, check hour
    vi.setSystemTime(now);
    vi.mocked(getNewestPriceCacheFetchedAt).mockResolvedValue(
      new Date(now.getTime() - 10 * 60_000),
    );

    const res = await cronGet("/api/prices/refresh?shard=0&shards=4");
    const body = await res.json();

    expect(body.skipped).toBe(true);
    expect(getNewestPriceCacheFetchedAt).toHaveBeenCalledOnce();
    expect(refreshAllFleetPrices).not.toHaveBeenCalled();
    expect(recordCronRun).not.toHaveBeenCalled();
  });

  it("refreshes when the off-hours cache lookup fails", async () => {
    vi.setSystemTime(new Date("2026-08-08T22:00:00.000Z")); // 00:00 CEST Sunday, check hour
    vi.mocked(getNewestPriceCacheFetchedAt).mockRejectedValue(
      new Error("db down"),
    );

    const res = await cronGet("/api/prices/refresh?shard=0&shards=4");
    const body = await res.json();

    expect(body.skipped).toBeUndefined();
    expect(refreshAllFleetPrices).toHaveBeenCalledOnce();
    expect(recordCronRun).toHaveBeenCalledOnce();
  });

  it("does not read price_cache before a market-hours run", async () => {
    vi.setSystemTime(new Date("2026-08-10T10:00:00.000Z"));

    const res = await cronGet("/api/prices/refresh?shard=0&shards=4");

    expect(res.status).toBe(200);
    expect(getNewestPriceCacheFetchedAt).not.toHaveBeenCalled();
    expect(refreshAllFleetPrices).toHaveBeenCalledOnce();
    expect(recordCronRun).toHaveBeenCalledOnce();
  });

  it("prod single-shard path ?shard=0&shards=1 refreshes the cache and applies all fleets", async () => {
    vi.setSystemTime(new Date("2026-08-10T10:00:00.000Z")); // market hours Monday

    const res = await cronGet("/api/prices/refresh?shard=0&shards=1");

    expect(res.status).toBe(200);
    expect(refreshAllFleetPrices).toHaveBeenCalledOnce();
    expect(refreshAllFleetPrices).toHaveBeenCalledWith(
      expect.objectContaining({ shard: 0, shards: 1, refreshCache: true }),
    );
    expect(recordCronRun).toHaveBeenCalledOnce();
  });

  it("apply-only shard inside the check window runs without a cache read", async () => {
    vi.setSystemTime(new Date("2026-08-08T22:02:00.000Z")); // 00:02 CEST Sunday, inside check window

    await cronGet("/api/prices/refresh?shard=1&shards=4");

    expect(getNewestPriceCacheFetchedAt).not.toHaveBeenCalled();
    expect(refreshAllFleetPrices).toHaveBeenCalledOnce();
    expect(recordCronRun).toHaveBeenCalledOnce();
  });
});
