import { describe, expect, it } from "vitest";
import {
  aiEquityDayMoveImpactScore,
  assertAiEquityContextSafe,
  buildAiEquitySnapshotContext,
  filterAiEquityFleetRows,
  isAiEquityFleetRow,
} from "@/lib/captain/ai/ai-equity-context-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";

function row(
  partial: Partial<FleetRow> & Pick<FleetRow, "symbol" | "assetClass">,
): FleetRow {
  return {
    id: partial.id ?? "1",
    name: partial.name ?? null,
    accountId: partial.accountId ?? "acc",
    accountName: partial.accountName ?? "Broker",
    accountColor: null,
    ownerLabel: null,
    currency: "EUR",
    quantity: partial.quantity ?? 10,
    avgCost: partial.avgCost ?? 100,
    costBasis: partial.costBasis ?? 1000,
    lastPrice: partial.lastPrice ?? 110,
    marketValue: partial.marketValue ?? 1100,
    unrealizedPnl: partial.unrealizedPnl ?? 100,
    unrealizedPct: partial.unrealizedPct ?? 10,
    sharePnl: null,
    lastPurchaseDate: null,
    dayChangePct: partial.dayChangePct ?? 1.2,
    weightPct: partial.weightPct ?? null,
    sector: partial.sector ?? null,
    roic: null,
    ev: null,
    ebitda: null,
    notes: null,
    momentum: partial.momentum ?? {
      score: 72,
      signal: "strong",
      rsi14: null,
      macd: null,
      macdSignal: null,
      strength52w: null,
    },
    sparklineCloses: [],
    pricingTicker: null,
    instrumentIsin: null,
    instrumentWkn: null,
    priceFeedStatus: "live",
    priceUpdatedAt: null,
    ...partial,
  };
}

describe("ai-equity-context-shared", () => {
  const mixed = [
    row({ symbol: "AAPL", assetClass: "us_equity", marketValue: 6000 }),
    row({ symbol: "VWCE", assetClass: "etf", marketValue: 4000 }),
    row({ symbol: "BTC", assetClass: "bitcoin", marketValue: 50_000 }),
    row({ symbol: "CASH:EUR", assetClass: "cash", marketValue: 10_000 }),
    row({ symbol: "MSTR", assetClass: "us_equity", marketValue: 2000 }),
  ];

  it("excludes BTC, cash, and non-equity asset classes", () => {
    expect(isAiEquityFleetRow({ symbol: "BTC", assetClass: "bitcoin" })).toBe(
      false,
    );
    expect(isAiEquityFleetRow({ symbol: "CASH:EUR", assetClass: "cash" })).toBe(
      false,
    );
    expect(
      isAiEquityFleetRow({ symbol: "AAPL", assetClass: "us_equity" }),
    ).toBe(true);
    expect(filterAiEquityFleetRows(mixed)).toHaveLength(3);
  });

  it("builds percentage-only context without treasury leakage", () => {
    const context = buildAiEquitySnapshotContext(mixed, {
      includeMovers: true,
      maxPositions: 8,
    });

    expect(context).toContain("AAPL");
    expect(context).toContain("VWCE");
    expect(context).toContain("% weight");
    expect(context).not.toMatch(/BTC|bitcoin|cash|treasury|AUM/i);
    expect(context).not.toMatch(/€|EUR/);
    expect(assertAiEquityContextSafe(context)).toBeUndefined();
  });

  it("weights sum relative to equities book only", () => {
    const context = buildAiEquitySnapshotContext(mixed);
    expect(context).toContain("50.0% weight");
    expect(context).toContain("33.3% weight");
    expect(context).toContain("16.7% weight");
  });

  it("omits company names so Bitcoin in issuer titles cannot trip the guard", () => {
    const rows = [
      row({
        symbol: "GBTC",
        assetClass: "etf",
        name: "Grayscale Bitcoin Trust",
        marketValue: 5000,
      }),
      row({ symbol: "AAPL", assetClass: "us_equity", marketValue: 5000 }),
    ];
    const context = buildAiEquitySnapshotContext(rows);
    expect(context).toContain("GBTC");
    expect(context).not.toContain("Grayscale");
    expect(context).not.toContain("Bitcoin Trust");
    expect(assertAiEquityContextSafe(context)).toBeUndefined();
  });

  it("throws when forbidden tokens appear in context", () => {
    expect(() => assertAiEquityContextSafe("BTC weight 40%")).toThrow(
      /forbidden treasury/i,
    );
    expect(() => assertAiEquityContextSafe("Position MV €1,200")).toThrow(
      /currency amounts/i,
    );
  });

  it("ranks day moves by |weight × day %| not raw day %", () => {
    // TINY +8% on 10% weight = 80; CORE +2% on 90% weight = 180 → CORE first.
    // Raw |day %| would put TINY first.
    const rows = [
      row({
        symbol: "TINY",
        assetClass: "us_equity",
        marketValue: 1_000,
        dayChangePct: 8,
      }),
      row({
        symbol: "CORE",
        assetClass: "us_equity",
        marketValue: 9_000,
        dayChangePct: 2,
      }),
    ];
    const context = buildAiEquitySnapshotContext(rows, {
      includeMovers: true,
      maxMovers: 2,
    });
    const movesSection = context.split("TOP DAY MOVES")[1] ?? "";
    const tinyIdx = movesSection.indexOf("TINY");
    const coreIdx = movesSection.indexOf("CORE");
    expect(coreIdx).toBeGreaterThanOrEqual(0);
    expect(tinyIdx).toBeGreaterThanOrEqual(0);
    expect(coreIdx).toBeLessThan(tinyIdx);
    expect(aiEquityDayMoveImpactScore({ weightPct: 90, dayChangePct: 2 })).toBe(
      180,
    );
    expect(aiEquityDayMoveImpactScore({ weightPct: 10, dayChangePct: 8 })).toBe(
      80,
    );
  });
});
