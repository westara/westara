import { describe, expect, it } from "vitest";

import {
  formatRadarLastScanLabel,
  formatRadarPhaseLabel,
  formatRadarScanTabBadge,
  isRadarEquityHolding,
  isRadarRowPending,
  RADAR_MOMENTUM_MIN_HISTORY_DAYS,
  radarPendingHistoryMessage,
} from "@/lib/captain/radar/radar-shared";

describe("radar scan status helpers", () => {
  it("formats phase label with avg score", () => {
    expect(
      formatRadarPhaseLabel({
        scannedCount: 7,
        scoredCount: 7,
        avgScore: 35.4,
      }),
    ).toBe("7/7 scored · avg 35");
    expect(
      formatRadarPhaseLabel({
        scannedCount: 0,
        scoredCount: 0,
        avgScore: null,
      }),
    ).toBe("No fleet");
  });

  it("formats last scan label", () => {
    expect(formatRadarLastScanLabel(null)).toBe("Never");
    expect(formatRadarLastScanLabel("invalid")).toBe("Never");
    const label = formatRadarLastScanLabel("2026-07-04T19:35:00.000Z");
    expect(label).toMatch(/\d{2}\.\d{2}\./);
  });

  it("formats scan tab badge", () => {
    expect(
      formatRadarScanTabBadge({
        scanning: true,
        scoredCount: 5,
        totalCount: 12,
      }),
    ).toBe("Scanning… 5/12");
    expect(
      formatRadarScanTabBadge({
        scanning: true,
        scoredCount: 0,
        totalCount: 12,
      }),
    ).toBe("Scanning…");
    expect(
      formatRadarScanTabBadge({
        scanning: false,
        scoredCount: 8,
        totalCount: 12,
      }),
    ).toBe("8/12 scored");
    expect(
      formatRadarScanTabBadge({
        scanning: false,
        scoredCount: 0,
        totalCount: 0,
      }),
    ).toBeNull();
  });

  it("detects pending rows", () => {
    expect(isRadarRowPending({ compositeScore: 72, needsHistory: false })).toBe(
      false,
    );
    expect(
      isRadarRowPending({ compositeScore: null, needsHistory: true }),
    ).toBe(true);
    expect(isRadarRowPending({ compositeScore: 55, needsHistory: true })).toBe(
      true,
    );
  });

  it("builds pending history copy", () => {
    expect(radarPendingHistoryMessage(0)).toContain(
      String(RADAR_MOMENTUM_MIN_HISTORY_DAYS),
    );
    expect(radarPendingHistoryMessage(12)).toContain("12/35");
    expect(radarPendingHistoryMessage(12)).toContain("rescanning soon");
  });
});

describe("isRadarEquityHolding", () => {
  it("includes brokerage equities", () => {
    expect(
      isRadarEquityHolding({
        symbol: "AAPL",
        assetClass: "us_equity",
        accountType: "bank_portfolio",
      }),
    ).toBe(true);
  });

  it("excludes cash holdings and accounts", () => {
    expect(
      isRadarEquityHolding({
        symbol: "EUR",
        assetClass: "cash",
        accountType: "bank_cash",
      }),
    ).toBe(false);
    expect(
      isRadarEquityHolding({
        symbol: "AAPL",
        assetClass: "us_equity",
        accountType: "bank_cash",
      }),
    ).toBe(false);
  });

  it("excludes BTC holdings and accounts", () => {
    expect(
      isRadarEquityHolding({
        symbol: "BTC",
        assetClass: "bitcoin",
        accountType: "btc_wallet",
      }),
    ).toBe(false);
    expect(
      isRadarEquityHolding({
        symbol: "MARA",
        assetClass: "us_equity",
        accountType: "btc_exchange",
      }),
    ).toBe(false);
  });
});
