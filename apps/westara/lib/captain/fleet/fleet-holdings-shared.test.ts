import { describe, expect, it } from "vitest";
import {
  computeHoldingMetrics,
  computeSharePnl,
  normalizeHoldingSymbol,
  parseOptionalNumber,
} from "@/lib/captain/fleet/fleet-holdings-shared";
import { buildFleetPositionHref } from "@/lib/captain/fleet/fleet-shared";

describe("buildFleetPositionHref", () => {
  it("builds highlight and optional account filter params", () => {
    expect(buildFleetPositionHref({ symbol: "BTC" })).toBe(
      "/fleet?highlight=BTC",
    );
    expect(
      buildFleetPositionHref({
        symbol: "AAPL",
        accountId: "acct-1",
      }),
    ).toBe("/fleet?highlight=AAPL&accountId=acct-1");
  });
});

describe("normalizeHoldingSymbol", () => {
  it("uppercases and trims symbols", () => {
    expect(normalizeHoldingSymbol(" btc ")).toBe("BTC");
  });
});

describe("parseOptionalNumber", () => {
  it("returns null for empty input", () => {
    expect(parseOptionalNumber("")).toBeNull();
    expect(parseOptionalNumber("   ")).toBeNull();
  });

  it("parses decimals with comma or dot", () => {
    expect(parseOptionalNumber("1,5")).toBe(1.5);
    expect(parseOptionalNumber("42.5")).toBe(42.5);
  });

  it("returns null for invalid numbers", () => {
    expect(parseOptionalNumber("abc")).toBeNull();
  });
});

describe("computeHoldingMetrics", () => {
  it("computes cost basis and market value from quantity and prices", () => {
    const metrics = computeHoldingMetrics(10, 100, 120);
    expect(metrics.costBasis).toBe(1000);
    expect(metrics.marketValue).toBe(1200);
    expect(metrics.unrealizedPnl).toBe(200);
    expect(metrics.unrealizedPct).toBe(20);
  });

  it("clamps extreme unrealized pct to fit holdings column", () => {
    const metrics = computeHoldingMetrics(1, 1, 54_139);
    expect(metrics.unrealizedPct).toBe(9999.9999);
  });

  it("falls back to cost basis when last price is missing", () => {
    const metrics = computeHoldingMetrics(2, 50, null);
    expect(metrics.costBasis).toBe(100);
    expect(metrics.marketValue).toBe(100);
    expect(metrics.unrealizedPnl).toBe(0);
    expect(metrics.unrealizedPct).toBe(0);
  });

  it("returns null metrics when avg cost is missing", () => {
    const metrics = computeHoldingMetrics(5, null, 10);
    expect(metrics.costBasis).toBeNull();
    expect(metrics.marketValue).toBe(50);
    expect(metrics.unrealizedPnl).toBeNull();
  });
});

describe("computeSharePnl", () => {
  it("computes per-share gain from avg cost and last price", () => {
    expect(computeSharePnl(100, 110)).toBe(10);
  });

  it("returns null when price inputs are missing", () => {
    expect(computeSharePnl(null, 110)).toBeNull();
  });
});
