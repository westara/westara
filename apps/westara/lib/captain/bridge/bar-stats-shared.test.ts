import { describe, expect, it } from "vitest";

import {
  emptyBarStatsPresentation,
  formatBarTreasuryStats,
} from "@/lib/captain/bridge/bar-stats-shared";
import { BAR_NO_FLEET_LABEL } from "@/lib/captain/fleet/fleet-empty-shared";

describe("emptyBarStatsPresentation", () => {
  it("shows honest no-fleet label in the sticky bar", () => {
    const bar = emptyBarStatsPresentation();
    expect(bar.aumLabel).toBe(BAR_NO_FLEET_LABEL);
    expect(bar.aumLabel).not.toContain("1.150");
    expect(bar.aumLabel).not.toMatch(/\d{3}[.,]\d{3}/);
  });

  it("marks empty fleet state for client chrome", () => {
    const bar = emptyBarStatsPresentation();
    expect(bar.hasData).toBe(false);
    expect(bar.dayChangeLabel).toBe("—");
    expect(bar.btcDominanceLabel).toBe("—");
  });
});

describe("formatBarTreasuryStats", () => {
  it("formats allocation label for the sticky bar (en-US)", () => {
    const stats = formatBarTreasuryStats(
      {
        totalAum: 100_000,
        cashValue: 10_000,
        btcValue: 40_000,
        xbtValue: 0,
        equitiesValue: 50_000,
        debtValue: 0,
        cashPct: 10,
        btcPct: 40,
        xbtPct: 0,
        equitiesPct: 50,
        cashCurrencies: ["EUR"],
        cashAsOfDate: "2026-03-31",
      },
      "en-US",
    );
    expect(stats.allocationLabel).toBe(
      "50.0% Investments · 10.0% EUR · 40.0% Bitcoin",
    );
    expect(stats.equitiesPct).toBe(50);
    expect(stats.cashCurrencies).toEqual(["EUR"]);
    expect(stats.cashAsOfDate).toBe("2026-03-31");
  });

  it("uses DE separators in fallback allocation label", () => {
    const stats = formatBarTreasuryStats(
      {
        totalAum: 100_000,
        cashValue: 10_200,
        btcValue: 39_300,
        xbtValue: 0,
        equitiesValue: 50_500,
        debtValue: 0,
        cashPct: 10.2,
        btcPct: 39.3,
        xbtPct: 0,
        equitiesPct: 50.5,
        cashCurrencies: ["EUR"],
        cashAsOfDate: null,
      },
      "de-DE",
    );
    expect(stats.allocationLabel).toBe(
      "50,5\u00a0% Investments · 10,2\u00a0% EUR · 39,3\u00a0% Bitcoin",
    );
  });

  it("keeps generic cash word when currencies are mixed", () => {
    const stats = formatBarTreasuryStats(
      {
        totalAum: 100_000,
        cashValue: 10_000,
        btcValue: 40_000,
        xbtValue: 0,
        equitiesValue: 50_000,
        debtValue: 0,
        cashPct: 10,
        btcPct: 40,
        xbtPct: 0,
        equitiesPct: 50,
        cashCurrencies: ["EUR", "USD"],
        cashAsOfDate: null,
      },
      "en-US",
    );
    expect(stats.allocationLabel).toBe(
      "50.0% Investments · 10.0% cash · 40.0% Bitcoin",
    );
  });

  it("names Bitcoin XBT only when the book holds no Bitcoin BTC", () => {
    const treasury = {
      totalAum: 100_000,
      cashValue: 10_000,
      btcValue: 0,
      xbtValue: 40_000,
      equitiesValue: 50_000,
      debtValue: 0,
      cashPct: 10,
      btcPct: 0,
      xbtPct: 40,
      equitiesPct: 50,
      cashCurrencies: ["EUR"],
      cashAsOfDate: null,
    };
    expect(formatBarTreasuryStats(treasury, "en-US").allocationLabel).toBe(
      "50.0% Investments · 10.0% EUR · 40.0% Bitcoin XBT",
    );
    expect(
      formatBarTreasuryStats(
        {
          ...treasury,
          btcValue: 30_000,
          xbtValue: 10_000,
          btcPct: 30,
          xbtPct: 10,
        },
        "en-US",
      ).allocationLabel,
    ).toBe("50.0% Investments · 10.0% EUR · 40.0% Bitcoin");
  });
});
