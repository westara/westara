import { describe, expect, it } from "vitest";

import {
  buildMonthWealthChange,
  buildMonthWealthMixRows,
  classifyMonthWealthResidual,
  detectMonthWealthCoverage,
  estimatePositionMonthPnl,
  monthStartIso,
  monthWealthFooterLines,
  monthWealthHasMaterialTradesBetween,
  monthWealthIdentityHolds,
  monthWealthLookHref,
  monthWealthPeriodPair,
  monthWealthWaterfallLines,
  monthWealthWhyFocus,
  shouldShowMonthWealthCard,
} from "@/lib/captain/bridge/bridge-month-wealth-shared";

describe("monthStartIso", () => {
  it("pads month", () => {
    expect(monthStartIso(2026, 8)).toBe("2026-08-01");
    expect(monthStartIso(2026, 1)).toBe("2026-01-01");
  });
});

describe("estimatePositionMonthPnl", () => {
  it("backs out prior mark so +10% on 11k is +1k", () => {
    expect(
      estimatePositionMonthPnl({
        symbol: "SAP",
        marketValue: 11_000,
        lastPrice: 110,
        startPrice: 100,
      }),
    ).toBeCloseTo(1_000, 6);
  });

  it("is 0 when month-start price is missing", () => {
    expect(
      estimatePositionMonthPnl({
        symbol: "BKNG",
        marketValue: 28_500,
        lastPrice: 180,
        startPrice: null,
      }),
    ).toBe(0);
  });
});

describe("buildMonthWealthChange", () => {
  it("closes the mock dashboard identity", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 44_200,
      monthDelta: 1_840,
      income: 1_400,
      expense: 680,
      positions: [
        {
          symbol: "ETF",
          marketValue: 12_320,
          lastPrice: 112,
          startPrice: 101.8181818182,
        },
      ],
    });
    expect(monthWealthIdentityHolds(change)).toBe(true);
    expect(change.investmentPnl).toBeCloseTo(1_120, 0);
    expect(change.income).toBe(1_400);
    expect(change.expense).toBe(680);
    expect(change.residualKind).toBe("none");
    expect(change.investmentDrivers).toEqual(["ETF"]);
  });

  it("puts a Giro/card clone jump in residual, not markets", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 439_400,
      monthDelta: 123_400,
      income: 0,
      expense: 0,
      positions: [
        {
          symbol: "BKNG",
          marketValue: 28_500,
          lastPrice: 179.84,
          startPrice: 177.7,
        },
        {
          symbol: "DN3",
          marketValue: 12_000,
          lastPrice: 1.204,
          startPrice: 1.26,
        },
      ],
    });
    expect(monthWealthIdentityHolds(change)).toBe(true);
    expect(Math.abs(change.investmentPnl)).toBeLessThan(1_000);
    expect(change.residual).toBeGreaterThan(120_000);
    expect(change.residualKind).toBe("cash_in");
  });

  it("absorbs a missing month-start mark into residual", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 100_000,
      monthDelta: 8_480,
      income: 0,
      expense: 0,
      positions: [
        {
          symbol: "886738",
          marketValue: 8_480,
          lastPrice: 42.4,
          startPrice: null,
        },
      ],
    });
    expect(change.investmentPnl).toBe(0);
    expect(change.residual).toBe(8_480);
    expect(monthWealthIdentityHolds(change)).toBe(true);
  });

  it("labels new lots when invested Δ is unexplained and cash is not", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 50_000,
      monthDelta: 5_000,
      income: 0,
      expense: 0,
      cashAum: 10_000,
      priorCashAum: 10_000,
      positions: [
        {
          symbol: "SAP",
          marketValue: 40_000,
          lastPrice: 100,
          startPrice: 100,
        },
      ],
    });
    expect(change.investmentPnl).toBe(0);
    expect(change.residual).toBe(5_000);
    expect(change.residualKind).toBe("new_lots");
    expect(monthWealthIdentityHolds(change)).toBe(true);
  });

  it("pulls prior-month Giro Abrechnung out of Rest so Rest can hide", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 300_000,
      monthDelta: 20_000,
      investmentPnl: 30_000,
      income: 7_000,
      expense: 9_000,
      valuta: -8_200,
      valutaTrades: [
        { symbol: "BKNG", date: "2026-07-30" },
        { symbol: "AMZN", date: "2026-07-30" },
      ],
      positions: [],
    });
    expect(monthWealthIdentityHolds(change)).toBe(true);
    expect(change.valuta).toBe(-8_200);
    expect(change.residualKind).toBe("none");
    expect(Math.abs(change.residual)).toBeLessThan(300);
    expect(monthWealthFooterLines(change).map((line) => line.id)).toEqual([
      "delta",
      "investment",
      "cash",
      "valuta",
    ]);
  });

  it("pulls a start-snapshot hole out of Rest as holdings catch-up", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 7,
      netWorth: 300_000.4,
      monthDelta: 80_000,
      investmentPnl: 4_000,
      income: 7_000,
      expense: 5_000,
      coverage: 60_000.25,
      coverageFrom: "2026-06-30",
      coverageTo: "2026-07-01",
      lotNotional: 48_000,
      residualLots: [
        {
          symbol: "QCOM",
          date: "2026-07-17",
          amount: -12_000.25,
          kind: "buy",
        },
        {
          symbol: "MSFT",
          date: "2026-07-14",
          amount: 9_045,
          kind: "buy",
        },
      ],
      snapshotStartDate: "2026-06-30",
      snapshotStartAum: 220_000.4,
      snapshotEndDate: "2026-07-31",
      snapshotEndAum: 300_000.4,
      positions: [],
    });
    expect(monthWealthIdentityHolds(change)).toBe(true);
    expect(change.coverage).toBe(60_000.25);
    expect(change.residualKind).toBe("new_lots");
    expect(change.residualLots.map((row) => row.symbol)).toEqual([
      "QCOM",
      "MSFT",
    ]);
    expect(monthWealthFooterLines(change).map((line) => line.id)).toEqual([
      "delta",
      "investment",
      "cash",
      "coverage",
      "residual",
    ]);
  });
});

describe("classifyMonthWealthResidual", () => {
  it("hides noise below the floor", () => {
    expect(classifyMonthWealthResidual(10, 400_000)).toBe("none");
    expect(classifyMonthWealthResidual(-500, 400_000)).toBe("mixed");
    expect(classifyMonthWealthResidual(500, 400_000)).toBe("cash_in");
  });

  it("uses cash vs invested split when the prior snapshot has it", () => {
    expect(
      classifyMonthWealthResidual(8_000, 400_000, {
        unexplainedCash: 7_500,
        unexplainedInvested: 500,
      }),
    ).toBe("cash_in");
    expect(
      classifyMonthWealthResidual(8_000, 400_000, {
        unexplainedCash: 400,
        unexplainedInvested: 7_600,
      }),
    ).toBe("new_lots");
    expect(
      classifyMonthWealthResidual(8_000, 400_000, {
        unexplainedCash: 4_000,
        unexplainedInvested: 4_000,
      }),
    ).toBe("mixed");
  });
});

describe("monthWealthFooterLines", () => {
  it("omits residual when it is noise", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 44_200,
      monthDelta: 1_840,
      income: 1_400,
      expense: 680,
      positions: [
        {
          symbol: "ETF",
          marketValue: 12_320,
          lastPrice: 112,
          startPrice: 101.8181818182,
        },
      ],
    });
    const lines = monthWealthFooterLines(change);
    expect(lines.map((line) => line.id)).toEqual([
      "delta",
      "investment",
      "cash",
    ]);
    expect(lines.find((line) => line.id === "cash")?.amount).toBe(720);
    expect(shouldShowMonthWealthCard(change)).toBe(true);
  });
});

describe("monthWealthWaterfallLines", () => {
  it("keeps two drivers when tiles are gone (markets + cash)", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 44_200,
      monthDelta: 1_840,
      income: 1_400,
      expense: 680,
      positions: [
        {
          symbol: "ETF",
          marketValue: 12_320,
          lastPrice: 112,
          startPrice: 101.8181818182,
        },
      ],
    });
    expect(monthWealthFooterLines(change)).toHaveLength(3);
    expect(monthWealthWaterfallLines(change).map((line) => line.id)).toEqual([
      "investment",
      "cash",
    ]);
  });

  it("matches footer driver amounts and omits delta", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 400_000,
      monthDelta: -8_465,
      income: 2_400,
      expense: 680,
      valuta: -10_185,
      positions: [],
    });
    const footer = monthWealthFooterLines(change);
    const waterfall = monthWealthWaterfallLines(change);
    expect(waterfall.map((line) => line.id)).toEqual([
      "investment",
      "cash",
      "valuta",
    ]);
    expect(waterfall.map((line) => line.amount)).toEqual(
      footer.filter((line) => line.id !== "delta").map((line) => line.amount),
    );
    const mix = buildMonthWealthMixRows(waterfall);
    expect(mix).not.toBeNull();
    expect(mix).toHaveLength(3);
    const maxWidth = Math.max(...(mix ?? []).map((row) => row.widthPct));
    expect(maxWidth).toBe(100);
    expect(mix?.some((row) => row.tone === "crimson")).toBe(true);
    expect(mix?.some((row) => row.amount < 0)).toBe(true);
  });
});

describe("monthWealthLookHref", () => {
  const change = buildMonthWealthChange({
    year: 2026,
    month: 8,
    netWorth: 50_000,
    monthDelta: 5_000,
    income: 0,
    expense: 0,
    cashAum: 10_000,
    priorCashAum: 10_000,
    positions: [
      {
        symbol: "SAP",
        marketValue: 40_000,
        lastPrice: 100,
        startPrice: 100,
      },
    ],
  });

  it("sends cash saldo to Actuals and new lots to the logbook", () => {
    expect(monthWealthLookHref({ id: "cash", amount: 0 }, change)).toBe(
      "/budget/spend?year=2026&month=8",
    );
    expect(
      monthWealthLookHref(
        { id: "residual", amount: 5_000, residualKind: "new_lots" },
        change,
      ),
    ).toBe("/logbook");
    expect(
      monthWealthLookHref(
        { id: "residual", amount: 5_000, residualKind: "cash_in" },
        change,
      ),
    ).toBe("/fleet?view=cash");
    expect(monthWealthLookHref({ id: "delta", amount: 5_000 }, change)).toBe(
      "/fleet",
    );
    expect(monthWealthLookHref({ id: "valuta", amount: -10_185 }, change)).toBe(
      "/logbook",
    );
    expect(
      monthWealthLookHref({ id: "coverage", amount: 60_000 }, change),
    ).toBe("/fleet");
  });
});

describe("monthWealthWhyFocus", () => {
  it("names a cash-dominated residual as accounts", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 439_400,
      monthDelta: 123_400,
      income: 0,
      expense: 0,
      positions: [],
    });
    expect(monthWealthWhyFocus(change)).toBe("cash");
  });

  it("is mixed when spend is large but not 60% of the identity", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 418_000,
      monthDelta: 489,
      income: 8_888,
      expense: 22_834,
      positions: [],
    });
    expect(monthWealthWhyFocus(change)).toBe("mixed");
  });

  it("names markets when MTM is the bulk", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 44_200,
      monthDelta: 1_200,
      income: 80,
      expense: 40,
      positions: [
        {
          symbol: "ETF",
          marketValue: 12_320,
          lastPrice: 112,
          startPrice: 101.8181818182,
        },
      ],
    });
    expect(monthWealthWhyFocus(change)).toBe("markets");
  });

  it("names holdings catch-up when the start-snapshot hole is the bulk", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 7,
      netWorth: 400_000,
      monthDelta: 60_000,
      income: 0,
      expense: 0,
      coverage: 60_000,
      coverageFrom: "2026-06-30",
      coverageTo: "2026-07-01",
      positions: [],
    });
    expect(monthWealthWhyFocus(change)).toBe("coverage");
  });

  it("names valuta when settlement is the bulk of the identity", () => {
    const change = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 400_000,
      monthDelta: -10_185,
      income: 0,
      expense: 0,
      valuta: -10_185,
      positions: [],
    });
    expect(monthWealthWhyFocus(change)).toBe("valuta");
  });
});

describe("detectMonthWealthCoverage", () => {
  it("names the overnight 30 Jun → 1 Jul hole when no trades sit between", () => {
    const coverage = detectMonthWealthCoverage({
      priorDate: "2026-06-30",
      priorAum: 220_000.4,
      firstDate: "2026-07-01",
      firstAum: 280_000.65,
      monthStart: "2026-07-01",
      hasMaterialTradesBetween: false,
      netWorth: 300_000.4,
    });
    expect(coverage).toEqual({
      amount: 60_000.25,
      from: "2026-06-30",
      to: "2026-07-01",
    });
  });

  it("stays out when a buy sits between the snapshots", () => {
    expect(
      detectMonthWealthCoverage({
        priorDate: "2026-06-30",
        priorAum: 220_000.4,
        firstDate: "2026-07-01",
        firstAum: 280_000.65,
        monthStart: "2026-07-01",
        hasMaterialTradesBetween: true,
        netWorth: 300_000.4,
      }),
    ).toBeNull();
    expect(
      monthWealthHasMaterialTradesBetween(
        [{ date: "2026-07-01", type: "buy", amount: -5_000 }],
        "2026-06-30",
        "2026-07-01",
      ),
    ).toBe(true);
  });

  it("ignores a later in-month jump", () => {
    expect(
      detectMonthWealthCoverage({
        priorDate: "2026-06-30",
        priorAum: 220_000.4,
        firstDate: "2026-07-06",
        firstAum: 270_000.15,
        monthStart: "2026-07-01",
        hasMaterialTradesBetween: false,
        netWorth: 300_000.4,
      }),
    ).toBeNull();
  });

  it("keeps overnight mark-to-market in Markets, not Holdings", () => {
    expect(
      detectMonthWealthCoverage({
        priorDate: "2026-06-30",
        priorAum: 400_000,
        firstDate: "2026-07-01",
        firstAum: 402_000,
        monthStart: "2026-07-01",
        hasMaterialTradesBetween: false,
        netWorth: 402_000,
        overnightHoldingsMtm: 2_000,
      }),
    ).toBeNull();
  });

  it("keeps a books hole after subtracting overnight MTM", () => {
    expect(
      detectMonthWealthCoverage({
        priorDate: "2026-06-30",
        priorAum: 220_000.4,
        firstDate: "2026-07-01",
        firstAum: 282_000.65,
        monthStart: "2026-07-01",
        hasMaterialTradesBetween: false,
        netWorth: 300_000.4,
        overnightHoldingsMtm: 2_000,
      }),
    ).toEqual({
      amount: 60_000.25,
      from: "2026-06-30",
      to: "2026-07-01",
    });
  });

  it("does not treat overnight cash AIS as Holdings", () => {
    expect(
      detectMonthWealthCoverage({
        priorDate: "2026-06-30",
        priorAum: 400_000,
        firstDate: "2026-07-01",
        firstAum: 408_000,
        monthStart: "2026-07-01",
        hasMaterialTradesBetween: false,
        netWorth: 408_000,
        overnightHoldingsMtm: 2_000,
        priorCashAum: 50_000,
        firstCashAum: 56_000,
      }),
    ).toBeNull();
  });
});

describe("monthWealthPeriodPair", () => {
  it("maps the live calendar month to This and the closed prior to Last", () => {
    const live = buildMonthWealthChange({
      year: 2026,
      month: 8,
      netWorth: 44_200,
      monthDelta: 1_840,
      income: 1_400,
      expense: 680,
      positions: [],
    });
    const prior = buildMonthWealthChange({
      year: 2026,
      month: 7,
      netWorth: 42_360,
      monthDelta: 500,
      income: 0,
      expense: 0,
      coverage: 500,
      positions: [],
    });
    expect(monthWealthPeriodPair(live, prior)).toEqual({
      thisMonth: live,
      lastMonth: prior,
    });
  });
});
