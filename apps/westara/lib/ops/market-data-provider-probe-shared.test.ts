import { describe, expect, it } from "vitest";

import {
  buildOpsMarketDataProbeReport,
  type OpsMarketDataProbeResult,
  opsMarketDataProbeStatusLabel,
  summarizeOpsMarketDataProbe,
} from "@/lib/ops/market-data-provider-probe-shared";

function row(
  partial: Partial<OpsMarketDataProbeResult> &
    Pick<OpsMarketDataProbeResult, "provider" | "status">,
): OpsMarketDataProbeResult {
  return {
    label: partial.provider,
    configured: true,
    symbol: "AAPL",
    priceEur: partial.status === "ok" ? 100 : null,
    changePct: null,
    source: partial.status === "ok" ? "test" : null,
    latencyMs: 10,
    detail: null,
    ...partial,
  };
}

describe("market-data-provider-probe-shared", () => {
  it("labels probe statuses", () => {
    expect(opsMarketDataProbeStatusLabel("ok")).toBe("OK");
    expect(opsMarketDataProbeStatusLabel("failed")).toBe("Failed");
    expect(opsMarketDataProbeStatusLabel("skipped")).toBe("Skipped");
    expect(opsMarketDataProbeStatusLabel("rate_limited")).toBe("Rate limited");
  });

  it("summarizes path health from per-provider results", () => {
    const results = [
      row({ provider: "yahoo_eu", status: "ok" }),
      row({ provider: "polygon", status: "skipped", configured: false }),
      row({ provider: "finnhub", status: "failed" }),
      row({ provider: "coingecko", status: "ok" }),
    ];

    const summary = summarizeOpsMarketDataProbe(results);
    expect(summary.ok).toBe(2);
    expect(summary.failed).toBe(1);
    expect(summary.skipped).toBe(1);
    expect(summary.stocksPathHealthy).toBe(true);
    expect(summary.bitcoinPathHealthy).toBe(true);
  });

  it("marks stocks path unhealthy when no stock provider succeeds", () => {
    const report = buildOpsMarketDataProbeReport(
      [
        row({ provider: "polygon", status: "failed" }),
        row({ provider: "yahoo_us", status: "failed" }),
        row({ provider: "coingecko", status: "ok" }),
      ],
      "2026-07-29T12:00:00.000Z",
    );

    expect(report.summary.stocksPathHealthy).toBe(false);
    expect(report.summary.bitcoinPathHealthy).toBe(true);
    expect(report.generatedAt).toBe("2026-07-29T12:00:00.000Z");
  });
});
