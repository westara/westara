import { describe, expect, it } from "vitest";

import {
  assetClassSupportsFundamentals,
  buildFundamentalsSnapshot,
  emptyFundamentalsSnapshot,
  FUNDAMENTALS_NEGATIVE_TTL_MS,
  FUNDAMENTALS_TTL_MS,
  formatFundamentalsMetric,
  fundamentalsCacheKey,
  fundamentalsCacheTtlMs,
  hasAnyFundamentals,
  isFundamentalsCacheFresh,
  listFundamentalsDisplayChips,
  mergeFundamentalsSnapshots,
  missingFundamentalsMetrics,
  parseFundamentalsSource,
} from "@/lib/captain/fundamentals/fundamentals-shared";

describe("fundamentals-shared", () => {
  it("supports equity asset classes only", () => {
    expect(assetClassSupportsFundamentals("us_equity")).toBe(true);
    expect(assetClassSupportsFundamentals("eu_equity")).toBe(true);
    expect(assetClassSupportsFundamentals("etf")).toBe(true);
    expect(assetClassSupportsFundamentals("cash")).toBe(false);
    expect(assetClassSupportsFundamentals("bitcoin")).toBe(false);
  });

  it("builds stable market-aware cache keys", () => {
    expect(fundamentalsCacheKey("aapl")).toBe("AAPL");
    expect(fundamentalsCacheKey("AAPL", "NASDAQ:AAPL")).toBe("AAPL");
    // EU: venue and Yahoo forms collapse to the same key
    expect(fundamentalsCacheKey("SAP", "XETR:SAP")).toBe("SAP.DE");
    expect(fundamentalsCacheKey("SAP.DE")).toBe("SAP.DE");
    expect(fundamentalsCacheKey("SAP", "SAP.DE")).toBe("SAP.DE");
    expect(fundamentalsCacheKey("SAP", null, "eu_equity")).toBe("SAP");
    // Bare EU ticker with asset class alone stays bare (no venue to map);
    // pricingTicker / Yahoo form is preferred when present.
    expect(fundamentalsCacheKey("TTE", "XPAR:TTE")).toBe("TTE.PA");
  });

  it("detects empty vs populated snapshots", () => {
    const empty = buildFundamentalsSnapshot({
      symbol: "AAPL",
      source: "none",
    });
    expect(hasAnyFundamentals(empty)).toBe(false);
    expect(
      hasAnyFundamentals(
        buildFundamentalsSnapshot({
          symbol: "AAPL",
          peTtm: 28.4,
          source: "finnhub",
        }),
      ),
    ).toBe(true);
  });

  it("formats metric chips calmly", () => {
    expect(formatFundamentalsMetric("peTtm", 28.41)).toBe("28.4");
    expect(formatFundamentalsMetric("roic", 24.1)).toBe("24.1\u00a0%");
    expect(formatFundamentalsMetric("revenueGrowthYoy", 8.2)).toBe(
      "+8.2\u00a0%",
    );
    expect(formatFundamentalsMetric("revenueGrowthYoy", -3.5)).toBe(
      "−3.5\u00a0%",
    );
    expect(formatFundamentalsMetric("netDebtToEbitda", 0.68)).toBe("0.7×");
    expect(formatFundamentalsMetric("dividendYield", 0.45)).toBe("0.5\u00a0%");
  });

  it("lists only present metrics in stable order", () => {
    const chips = listFundamentalsDisplayChips(
      buildFundamentalsSnapshot({
        symbol: "AAPL",
        peTtm: 30,
        dividendYield: 0.5,
        source: "roic",
      }),
    );
    expect(chips.map((c) => c.id)).toEqual(["peTtm", "dividendYield"]);
  });

  it("checks cache freshness against TTL", () => {
    const now = Date.parse("2026-07-28T12:00:00.000Z");
    expect(
      isFundamentalsCacheFresh("2026-07-28T10:00:00.000Z", now, 24 * 3600_000),
    ).toBe(true);
    expect(
      isFundamentalsCacheFresh("2026-07-26T10:00:00.000Z", now, 24 * 3600_000),
    ).toBe(false);
  });

  it("merges Finnhub fill into ROIC primary (esp. dividend)", () => {
    const roic = buildFundamentalsSnapshot({
      symbol: "AAPL",
      peTtm: 34,
      roic: 59.8,
      netDebtToEbitda: 0.43,
      source: "roic",
      fetchedAt: "2026-07-28T10:00:00.000Z",
    });
    const finnhub = buildFundamentalsSnapshot({
      symbol: "AAPL",
      peTtm: 30,
      dividendYield: 0.45,
      source: "finnhub",
      fetchedAt: "2026-07-28T11:00:00.000Z",
    });
    const merged = mergeFundamentalsSnapshots(roic, finnhub);
    expect(merged).toMatchObject({
      peTtm: 34,
      roic: 59.8,
      netDebtToEbitda: 0.43,
      dividendYield: 0.45,
      source: "merged",
    });
    expect(missingFundamentalsMetrics(roic)).toContain("dividendYield");
    expect(missingFundamentalsMetrics(merged)).not.toContain("dividendYield");
  });

  it("uses secondary alone when primary is null", () => {
    const finnhub = buildFundamentalsSnapshot({
      symbol: "MSFT",
      peTtm: 35,
      source: "finnhub",
    });
    expect(mergeFundamentalsSnapshots(null, finnhub)?.source).toBe("finnhub");
  });

  it("negative cache helpers", () => {
    expect(emptyFundamentalsSnapshot("ZZZ").source).toBe("none");
    expect(hasAnyFundamentals(emptyFundamentalsSnapshot("ZZZ"))).toBe(false);
    expect(fundamentalsCacheTtlMs("none")).toBe(FUNDAMENTALS_NEGATIVE_TTL_MS);
    expect(fundamentalsCacheTtlMs("roic")).toBe(FUNDAMENTALS_TTL_MS);
    expect(parseFundamentalsSource("cache")).toBe("merged");
    expect(parseFundamentalsSource("roic")).toBe("roic");
  });

  it("normalizes asOf from Date objects", () => {
    const snap = buildFundamentalsSnapshot({
      symbol: "AAPL",
      peTtm: 1,
      source: "roic",
      asOf: new Date("2025-09-30T12:00:00.000Z"),
    });
    expect(snap.asOf).toBe("2025-09-30");
  });
});
