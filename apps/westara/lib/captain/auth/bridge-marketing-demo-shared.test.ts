import { describe, expect, it } from "vitest";

import {
  BRIDGE_MARKETING_DEMO_ALLOCATION,
  BRIDGE_MARKETING_DEMO_AUM,
  BRIDGE_MARKETING_DEMO_KPI,
} from "@/lib/captain/auth/bridge-marketing-demo-shared";

describe("bridge marketing demo", () => {
  it("uses EUR home currency with mixed cash for multi-currency proof", () => {
    expect(BRIDGE_MARKETING_DEMO_KPI.baseCurrency).toBe("EUR");
    expect(BRIDGE_MARKETING_DEMO_KPI.treasury?.cashCurrencies).toEqual([
      "EUR",
      "USD",
    ]);
  });

  it("shows three day-driver tickers that open Holdings", () => {
    expect(BRIDGE_MARKETING_DEMO_KPI.dayDrivers?.symbols).toEqual([
      "NVDA",
      "BTC",
      "AAPL",
    ]);
    expect(BRIDGE_MARKETING_DEMO_KPI.dayDrivers?.items).toHaveLength(3);
    expect(BRIDGE_MARKETING_DEMO_KPI.dayDrivers?.items[0]?.href).toContain(
      "highlight=NVDA",
    );
  });

  it("includes Bitcoin as a first-class treasury slice", () => {
    expect(BRIDGE_MARKETING_DEMO_KPI.btcWeightPct).toBeGreaterThan(0);
    expect(BRIDGE_MARKETING_DEMO_KPI.treasury?.btcValue).toBeGreaterThan(0);
    expect(
      BRIDGE_MARKETING_DEMO_ALLOCATION.some((slice) => slice.key === "bitcoin"),
    ).toBe(true);
  });

  it("keeps allocation totals aligned with AUM", () => {
    const sum = BRIDGE_MARKETING_DEMO_ALLOCATION.reduce(
      (acc, slice) => acc + slice.value,
      0,
    );
    expect(sum).toBe(BRIDGE_MARKETING_DEMO_AUM);
    expect(BRIDGE_MARKETING_DEMO_KPI.totalAum).toBe(BRIDGE_MARKETING_DEMO_AUM);
  });
});
