import { describe, expect, it } from "vitest";

import { DEFAULT_FORMAT_LOCALE } from "@/lib/captain/core/formatters";
import {
  fleetCashFxValueChange,
  fleetMobileDayChangeUnavailable,
  fleetMoveToneValue,
  fleetNicknameNameWhisper,
  fleetRowDayMove,
  fleetRowSincePurchaseMove,
  fleetSleeveCostSummary,
  fleetUnrealizedPctFromCost,
  formatFleetMoveWhisper,
} from "@/lib/captain/fleet/fleet-focus-shared";

describe("fleetNicknameNameWhisper", () => {
  it("returns the company name when it differs from the nickname", () => {
    expect(fleetNicknameNameWhisper({ symbol: "QCOM", name: "Qualcomm" })).toBe(
      "Qualcomm",
    );
  });

  it("falls back to the catalog when the holding label is empty or the ticker", () => {
    expect(fleetNicknameNameWhisper({ symbol: "QCOM", name: null })).toBe(
      "Qualcomm",
    );
    expect(fleetNicknameNameWhisper({ symbol: "QCOM", name: "qcom" })).toBe(
      "Qualcomm",
    );
    expect(fleetNicknameNameWhisper({ symbol: "YPF", name: "YPF" })).toBe(
      "YPF S.A.",
    );
  });

  it("omits when no distinct company name exists", () => {
    expect(fleetNicknameNameWhisper({ symbol: "AAPL", name: null })).toBeNull();
    expect(
      fleetNicknameNameWhisper({ symbol: "AAPL", name: "AAPL" }),
    ).toBeNull();
  });
});

function readableMove(value: string | null): string | null {
  return (
    value
      ?.replace(/\u2060/g, "")
      .replace(/[\u00A0\u202F]/g, " ")
      .replace(/ +/g, " ") ?? null
  );
}

describe("formatFleetMoveWhisper", () => {
  it("joins signed euro and percent with a mid-dot", () => {
    expect(
      readableMove(
        formatFleetMoveWhisper(
          { amount: -592.94, pct: -5.1, currency: "EUR" },
          DEFAULT_FORMAT_LOCALE,
        ),
      ),
    ).toMatch(/−592,94 € · −5,10 %/);
  });

  it("returns null when both parts are missing", () => {
    expect(
      formatFleetMoveWhisper(
        { amount: null, pct: null, currency: "EUR" },
        DEFAULT_FORMAT_LOCALE,
      ),
    ).toBeNull();
  });

  it("keeps a single part when the other is missing", () => {
    expect(
      readableMove(
        formatFleetMoveWhisper(
          { amount: null, pct: -0.56, currency: "EUR" },
          DEFAULT_FORMAT_LOCALE,
        ),
      ),
    ).toMatch(/−0,56 %/);
  });
});

describe("fleet row moves", () => {
  it("passes through since-purchase P&L", () => {
    expect(
      fleetRowSincePurchaseMove({
        unrealizedPnl: -592.94,
        unrealizedPct: -5.1,
      }),
    ).toEqual({ amount: -592.94, pct: -5.1 });
  });

  it("estimates the day euro move from mark and %", () => {
    const move = fleetRowDayMove({
      marketValue: 11_000,
      dayChangePct: 10,
    });
    expect(move.pct).toBe(10);
    expect(move.amount).toBeCloseTo(1_000, 6);
  });

  it("hides the phone day cell only when every visible row is stale", () => {
    const stale = { marketValue: 1000, dayChangePct: null };
    const fresh = { marketValue: 11_000, dayChangePct: 10 };
    expect(fleetMobileDayChangeUnavailable([])).toBe(false);
    expect(fleetMobileDayChangeUnavailable([stale, stale])).toBe(true);
    expect(fleetMobileDayChangeUnavailable([stale, fresh])).toBe(false);
  });
});

describe("fleetMoveToneValue", () => {
  it("prefers the euro amount over the percent", () => {
    expect(fleetMoveToneValue({ amount: -1, pct: 5 })).toBe(-1);
    expect(fleetMoveToneValue({ amount: null, pct: 5 })).toBe(5);
    expect(fleetMoveToneValue({ amount: null, pct: null })).toBeNull();
  });
});

describe("fleetUnrealizedPctFromCost", () => {
  it("is P&L over cost basis", () => {
    expect(fleetUnrealizedPctFromCost(-500, 10_000)).toBeCloseTo(-5, 6);
  });

  it("returns null when cost is missing or zero", () => {
    expect(fleetUnrealizedPctFromCost(-500, 0)).toBeNull();
    expect(fleetUnrealizedPctFromCost(-500, Number.NaN)).toBeNull();
  });
});

describe("fleetSleeveCostSummary", () => {
  it("hides a sleeve with no cost and no open P&L", () => {
    expect(fleetSleeveCostSummary(0, 0)).toBeNull();
    expect(fleetSleeveCostSummary(null, 100)).toBeNull();
  });

  it("keeps unrealized when cost is known", () => {
    expect(fleetSleeveCostSummary(200, 1_000)).toEqual({
      unrealizedPnl: 200,
      costBasis: 1_000,
      unrealizedPct: 20,
    });
  });

  it("keeps a gain that has no cost, without a percent", () => {
    expect(fleetSleeveCostSummary(50, 0)).toEqual({
      unrealizedPnl: 50,
      costBasis: 0,
      unrealizedPct: null,
    });
  });
});

describe("fleetCashFxValueChange", () => {
  const row = (
    currency: string,
    marketValue: number,
    costBasis: number,
    unrealizedPnl = marketValue - costBasis,
  ) => ({ currency, marketValue, costBasis, unrealizedPnl });

  it("skips book-currency cash and a foreign box marked flat at today's rate", () => {
    expect(
      fleetCashFxValueChange(
        [row("EUR", 4_000, 4_000, 0), row("USD", 90, 90, 0)],
        "EUR",
      ),
    ).toBeNull();
  });

  it("sums the booked FX gap on foreign cash only", () => {
    expect(
      fleetCashFxValueChange(
        [row("EUR", 4_000, 4_000, 0), row("USD", 920, 900, 20)],
        "eur",
      ),
    ).toEqual({ unrealizedPnl: 20, unrealizedPct: expect.closeTo(20 / 9, 6) });
  });

  it("drops a sub-euro gap that would print as zero whole euros", () => {
    expect(
      fleetCashFxValueChange([row("USD", 100.4, 100, 0.4)], "EUR"),
    ).toBeNull();
  });

  it("sums foreign gaps before the half-unit cutoff", () => {
    expect(
      fleetCashFxValueChange(
        [row("USD", 100.4, 100, 0.4), row("CHF", 50.4, 50, 0.4)],
        "EUR",
      ),
    ).toEqual({
      unrealizedPnl: 0.8,
      unrealizedPct: expect.closeTo((0.8 / 150) * 100, 6),
    });
  });

  it("hides a net that is under half a unit after offsetting gaps", () => {
    expect(
      fleetCashFxValueChange(
        [row("USD", 100.49, 100, 0.49), row("CHF", 49.49, 50, -0.51)],
        "EUR",
      ),
    ).toBeNull();
  });
});
