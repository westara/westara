import { describe, expect, it } from "vitest";

import {
  ALPHA_VANTAGE_CONSOLE_URL,
  COINGECKO_CONSOLE_URL,
  FINNHUB_CONSOLE_URL,
  POLYGON_CONSOLE_URL,
  ROIC_CONSOLE_URL,
} from "@/lib/captain/integrations/pricing-integration-shared";
import {
  aggregateOpsPriceCacheSources,
  buildMarketDataTips,
  buildOpsFundamentalsProviderFlags,
  buildOpsMarketDataProviderFlags,
  dominantLiveCacheSource,
  isOpsPriceCacheTestStub,
  minutesSinceIso,
  OPS_MARKET_DATA_CONSOLE_LINKS,
  opsFundamentalsReadinessDetail,
  opsMarketDataProviderStatusLabel,
  opsMarketDataProviderTierLabel,
  parseOpsPriceCronRun,
  pickMarketDataNextAction,
  resolveOpsMarketDataReadiness,
} from "@/lib/ops/market-data-integration-shared";

describe("isOpsPriceCacheTestStub", () => {
  it("detects e2e_stub sources only", () => {
    expect(isOpsPriceCacheTestStub("e2e_stub")).toBe(true);
    expect(isOpsPriceCacheTestStub("E2E_STUB")).toBe(true);
    expect(isOpsPriceCacheTestStub("yfinance")).toBe(false);
    expect(isOpsPriceCacheTestStub(null)).toBe(false);
  });
});

describe("aggregateOpsPriceCacheSources", () => {
  it("groups and sorts vendor sources by count", () => {
    expect(
      aggregateOpsPriceCacheSources([
        { source: "yfinance" },
        { source: "polygon_last" },
        { source: "yfinance" },
        { source: null },
        { source: "  " },
        { source: "coingecko" },
      ]),
    ).toEqual([
      { source: "unknown", count: 2 },
      { source: "yfinance", count: 2 },
      { source: "coingecko", count: 1 },
      { source: "polygon_last", count: 1 },
    ]);
  });
});

describe("resolveOpsMarketDataReadiness", () => {
  it("is live when stocks and bitcoin ready", () => {
    expect(
      resolveOpsMarketDataReadiness({ stocksReady: true, bitcoinReady: true }),
    ).toBe("live");
  });

  it("is partial when only one side ready", () => {
    expect(
      resolveOpsMarketDataReadiness({ stocksReady: true, bitcoinReady: false }),
    ).toBe("partial");
    expect(
      resolveOpsMarketDataReadiness({ stocksReady: false, bitcoinReady: true }),
    ).toBe("partial");
  });

  it("is not_provisioned when nothing ready", () => {
    expect(
      resolveOpsMarketDataReadiness({
        stocksReady: false,
        bitcoinReady: false,
      }),
    ).toBe("not_provisioned");
  });
});

describe("buildOpsMarketDataProviderFlags", () => {
  it("includes dashboard URLs and tiers for all four quote providers", () => {
    const providers = buildOpsMarketDataProviderFlags({
      polygonConfigured: true,
      finnhubConfigured: false,
      coingeckoConfigured: false,
      alphaVantageConfigured: false,
    });

    expect(providers).toHaveLength(4);
    expect(providers.map((p) => p.envVar)).toEqual([
      "POLYGON_API_KEY",
      "FINNHUB_API_KEY",
      "COINGECKO_API_KEY",
      "ALPHA_VANTAGE_API_KEY",
    ]);
    expect(providers[0]).toMatchObject({
      configured: true,
      tier: "primary",
      dashboardUrl: POLYGON_CONSOLE_URL,
    });
    expect(providers[1]).toMatchObject({
      configured: false,
      tier: "fallback",
      dashboardUrl: FINNHUB_CONSOLE_URL,
    });
    expect(providers[2]).toMatchObject({
      configured: false,
      tier: "optional",
      dashboardUrl: COINGECKO_CONSOLE_URL,
    });
    expect(providers[3]).toMatchObject({
      configured: false,
      tier: "fallback",
      dashboardUrl: ALPHA_VANTAGE_CONSOLE_URL,
    });
  });
});

describe("buildOpsFundamentalsProviderFlags", () => {
  it("lists ROIC preferred and Finnhub metrics fallback", () => {
    const providers = buildOpsFundamentalsProviderFlags({
      roicConfigured: true,
      finnhubConfigured: false,
    });
    expect(providers).toHaveLength(2);
    expect(providers[0]).toMatchObject({
      envVar: "ROIC_API_KEY",
      configured: true,
      tier: "optional",
      dashboardUrl: ROIC_CONSOLE_URL,
    });
    expect(providers[1]).toMatchObject({
      envVar: "FINNHUB_API_KEY",
      configured: false,
      tier: "fallback",
      dashboardUrl: FINNHUB_CONSOLE_URL,
    });
  });
});

describe("opsFundamentalsReadinessDetail", () => {
  it("describes ready chain and empty state", () => {
    expect(opsFundamentalsReadinessDetail(true, true, true)).toContain(
      "ROIC.ai",
    );
    expect(opsFundamentalsReadinessDetail(false, false, false)).toContain(
      "ROIC_API_KEY",
    );
  });
});

describe("opsMarketDataProviderStatusLabel", () => {
  it("returns set when configured", () => {
    expect(
      opsMarketDataProviderStatusLabel({
        configured: true,
        tier: "primary",
        envVar: "POLYGON_API_KEY",
      }),
    ).toEqual({ ok: true, label: "set" });
  });

  it("returns optional for CoinGecko and ROIC when unset", () => {
    expect(
      opsMarketDataProviderStatusLabel({
        configured: false,
        tier: "optional",
        envVar: "COINGECKO_API_KEY",
      }),
    ).toEqual({ ok: false, label: "optional" });
    expect(
      opsMarketDataProviderStatusLabel({
        configured: false,
        tier: "optional",
        envVar: "ROIC_API_KEY",
      }),
    ).toEqual({ ok: false, label: "optional" });
  });

  it("returns missing for primary/fallback when unset", () => {
    expect(
      opsMarketDataProviderStatusLabel({
        configured: false,
        tier: "primary",
        envVar: "POLYGON_API_KEY",
      }),
    ).toEqual({ ok: false, label: "missing" });
    expect(
      opsMarketDataProviderStatusLabel({
        configured: false,
        tier: "fallback",
        envVar: "FINNHUB_API_KEY",
      }),
    ).toEqual({ ok: false, label: "missing" });
  });
});

describe("opsMarketDataProviderTierLabel", () => {
  it("labels tiers for operators", () => {
    expect(opsMarketDataProviderTierLabel("primary")).toBe("Recommended");
    expect(opsMarketDataProviderTierLabel("fallback")).toBe("Fallback");
    expect(opsMarketDataProviderTierLabel("optional")).toBe("Optional");
  });
});

describe("mark age and sources", () => {
  it("computes minutes since ISO", () => {
    expect(
      minutesSinceIso(
        "2026-09-14T08:00:00.000Z",
        Date.parse("2026-09-14T08:14:00.000Z"),
      ),
    ).toBe(14);
    expect(minutesSinceIso(null, Date.now())).toBeNull();
  });

  it("picks dominant live source ignoring stubs", () => {
    expect(
      dominantLiveCacheSource([
        { source: "e2e_stub", count: 40 },
        { source: "yfinance", count: 12 },
        { source: "polygon_last", count: 3 },
      ]),
    ).toBe("yfinance");
  });
});

describe("price cron parse and tips", () => {
  it("parses skip vs shard run", () => {
    const skip = parseOpsPriceCronRun({
      createdAt: "2026-09-14T08:00:00.000Z",
      metadata: {
        ok: true,
        skipped: true,
        reason: "off_hours_fresh",
        newestMarkAgeMs: 10 * 60_000,
        maxAgeMs: 25 * 60_000,
      },
    });
    expect(skip.skipped).toBe(true);
    expect(skip.detail).toMatch(/off-hours/);

    const run = parseOpsPriceCronRun({
      createdAt: new Date("2026-09-14T08:15:00.000Z"),
      metadata: {
        ok: true,
        skipped: false,
        shard: 2,
        shards: 4,
        durationMs: 1200,
      },
    });
    expect(run.skipped).toBe(false);
    expect(run.shard).toBe(2);
    expect(run.shards).toBe(4);
  });

  it("ranks stale marks before yahoo-only", () => {
    const tips = buildMarketDataTips({
      readiness: "live",
      paidEquityConfigured: false,
      newestMarkAgeMinutes: 41,
      priceCacheStaleForHealth: true,
      testStubCount: 0,
      lastPriceCron: null,
      marketActiveNow: true,
      servedBy: "yfinance",
    });
    expect(pickMarketDataNextAction(tips)?.id).toBe("marks-stale");
    expect(tips.some((t) => t.id === "yahoo-only")).toBe(true);
    expect(tips.some((t) => t.id === "cron-missing")).toBe(true);
  });
});

describe("OPS_MARKET_DATA_CONSOLE_LINKS", () => {
  it("lists quote and fundamentals provider consoles", () => {
    expect(OPS_MARKET_DATA_CONSOLE_LINKS).toEqual([
      { label: "Polygon.io", href: POLYGON_CONSOLE_URL },
      { label: "Finnhub", href: FINNHUB_CONSOLE_URL },
      { label: "CoinGecko", href: COINGECKO_CONSOLE_URL },
      { label: "Alpha Vantage", href: ALPHA_VANTAGE_CONSOLE_URL },
      { label: "ROIC.ai", href: ROIC_CONSOLE_URL },
    ]);
  });
});
