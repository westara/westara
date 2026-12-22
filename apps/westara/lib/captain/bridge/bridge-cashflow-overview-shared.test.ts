import { describe, expect, it } from "vitest";

import {
  BRIDGE_CASHFLOW_CLOSED_ON_PLAN_MAX_PCT,
  BRIDGE_CASHFLOW_CLOSED_UNDER_PLAN_MAX_PCT,
  BRIDGE_CASHFLOW_PACE_COMFORTABLE_GAP,
  BRIDGE_CASHFLOW_PACE_TIGHT_GAP,
  bridgeCashflowPeriodAsOfKey,
  bridgeHouseholdActualsHref,
  buildBridgeCashflowBarWidths,
  buildBridgeCashflowOverviewPair,
  buildBridgeCashflowOverviewSnapshot,
  isCalendarMonthClosed,
  monthCalendarElapsedPct,
  parseBridgeCashflowPeriodPreference,
  refineBridgeCashflowSnapshotForNow,
  resolveBridgeCashflowClosedPace,
  resolveBridgeCashflowDefaultPeriod,
  resolveBridgeCashflowPace,
  resolveBridgeCashflowPeriod,
  serializeBridgeCashflowPeriodPreference,
} from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import {
  BRIDGE_CASHFLOW_TREND_MONTHS,
  BRIDGE_CASHFLOW_TREND_PAD,
  BRIDGE_CASHFLOW_TREND_VIEW_H,
  BRIDGE_CASHFLOW_TREND_YEAR_MONTHS,
  BRIDGE_CASHFLOW_TREND_ZERO_TICK,
  type BridgeCashflowTrendPoint,
  bridgeCashflowShowTopSpendTile,
  bridgeCashflowTrendBarCaption,
  bridgeCashflowTrendBarTone,
  bridgeCashflowTrendDirection,
  bridgeCashflowTrendPeriodKey,
  buildBridgeCashflowTrendPlot,
  buildBridgeCashflowTrendPoints,
  buildBridgeCashflowYtdSnapshot,
  hasBridgeCashflowNarrativeSignal,
  listBridgeCashflowTrendWindows,
  listBudgetPeriodsEndingAt,
  nearestBridgeCashflowTrendBarIndex,
  resolveBridgeCashflowTopSpendTile,
  resolveBridgeCashflowTrendWindow,
  shouldShowBridgeCashflowYtd,
  sliceBridgeCashflowTrendPoints,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";

describe("monthCalendarElapsedPct / isCalendarMonthClosed", () => {
  it("returns mid-month share for a day inside the month", () => {
    // March 2026 has 31 days; day 16 ≈ 51.6%
    const now = new Date(2026, 2, 16, 12, 0, 0);
    expect(monthCalendarElapsedPct(2026, 3, now)).toBeCloseTo(
      (16 / 31) * 100,
      5,
    );
    expect(isCalendarMonthClosed(2026, 3, now)).toBe(false);
  });

  it("returns 100 when the month is in the past", () => {
    const now = new Date(2026, 3, 1, 12, 0, 0);
    expect(monthCalendarElapsedPct(2026, 3, now)).toBe(100);
    expect(isCalendarMonthClosed(2026, 3, now)).toBe(true);
  });

  it("returns 0 when the month is in the future", () => {
    const now = new Date(2026, 1, 15, 12, 0, 0);
    expect(monthCalendarElapsedPct(2026, 3, now)).toBe(0);
    expect(isCalendarMonthClosed(2026, 3, now)).toBe(false);
  });

  it("keeps the last day of the month open (elapsed 100% but not closed)", () => {
    const lastDay = new Date(2026, 2, 31, 18, 0, 0);
    expect(monthCalendarElapsedPct(2026, 3, lastDay)).toBe(100);
    expect(isCalendarMonthClosed(2026, 3, lastDay)).toBe(false);
  });
});

describe("resolveBridgeCashflowPace", () => {
  it("returns null without a plan", () => {
    expect(
      resolveBridgeCashflowPace({
        expenseSpentPct: null,
        calendarElapsedPct: 50,
      }),
    ).toBeNull();
  });

  it("returns over_plan when spend exceeds plan", () => {
    expect(
      resolveBridgeCashflowPace({
        expenseSpentPct: 112,
        calendarElapsedPct: 40,
      }),
    ).toBe("over_plan");
  });

  it("returns comfortable when spend is well under calendar pace", () => {
    expect(
      resolveBridgeCashflowPace({
        expenseSpentPct: 20,
        calendarElapsedPct: 20 + BRIDGE_CASHFLOW_PACE_COMFORTABLE_GAP + 1,
      }),
    ).toBe("comfortable");
  });

  it("returns comfortable early in the month with low spend (relative ceiling)", () => {
    // Day ~1: cal ≈ 3%. Absolute −15pp is unreachable; 70% of calendar is.
    expect(
      resolveBridgeCashflowPace({
        expenseSpentPct: 0,
        calendarElapsedPct: 3,
      }),
    ).toBe("comfortable");
  });

  it("uses IANA timezone for calendar elapsed near UTC day boundaries", () => {
    // 2026-03-31 23:30 UTC → April 1 in Berlin → March is closed
    const lateUtc = new Date("2026-03-31T23:30:00.000Z");
    expect(monthCalendarElapsedPct(2026, 3, lateUtc, "Europe/Berlin")).toBe(
      100,
    );
    // Still March 31 in Los Angeles — last day, elapsed 100%, but not closed
    expect(
      monthCalendarElapsedPct(2026, 3, lateUtc, "America/Los_Angeles"),
    ).toBeCloseTo(100, 5);
  });

  it("returns tight when spend runs ahead of calendar", () => {
    expect(
      resolveBridgeCashflowPace({
        expenseSpentPct: 50 + BRIDGE_CASHFLOW_PACE_TIGHT_GAP,
        calendarElapsedPct: 50,
      }),
    ).toBe("tight");
  });

  it("returns on_track near calendar pace", () => {
    expect(
      resolveBridgeCashflowPace({
        expenseSpentPct: 52,
        calendarElapsedPct: 50,
      }),
    ).toBe("on_track");
  });
});

describe("resolveBridgeCashflowClosedPace", () => {
  it("returns null without a plan", () => {
    expect(resolveBridgeCashflowClosedPace(null)).toBeNull();
  });

  it("returns over_plan above 100%", () => {
    expect(resolveBridgeCashflowClosedPace(105)).toBe("over_plan");
  });

  it("returns comfortable when under plan", () => {
    expect(resolveBridgeCashflowClosedPace(80)).toBe("comfortable");
  });

  it("returns on_track near full plan", () => {
    expect(resolveBridgeCashflowClosedPace(98)).toBe("on_track");
  });

  it("maps closed-pace band edges", () => {
    expect(
      resolveBridgeCashflowClosedPace(
        BRIDGE_CASHFLOW_CLOSED_UNDER_PLAN_MAX_PCT,
      ),
    ).toBe("comfortable");
    expect(
      resolveBridgeCashflowClosedPace(
        BRIDGE_CASHFLOW_CLOSED_UNDER_PLAN_MAX_PCT + 0.1,
      ),
    ).toBe("on_track");
    expect(
      resolveBridgeCashflowClosedPace(BRIDGE_CASHFLOW_CLOSED_ON_PLAN_MAX_PCT),
    ).toBe("on_track");
    expect(
      resolveBridgeCashflowClosedPace(
        BRIDGE_CASHFLOW_CLOSED_ON_PLAN_MAX_PCT + 0.1,
      ),
    ).toBe("over_plan");
  });
});

describe("resolveBridgeCashflowDefaultPeriod", () => {
  it("always lands on This month, even early in the month", () => {
    expect(
      resolveBridgeCashflowDefaultPeriod({
        now: new Date(2026, 3, 3, 12, 0, 0),
        previousHasSignal: true,
        currentHasSignal: true,
      }),
    ).toBe("current");
  });

  it("still lands on This when only last month has signal", () => {
    expect(
      resolveBridgeCashflowDefaultPeriod({
        now: new Date(2026, 3, 20, 12, 0, 0),
        previousHasSignal: true,
        currentHasSignal: false,
      }),
    ).toBe("current");
  });

  it("lands on This when previous has no signal", () => {
    expect(
      resolveBridgeCashflowDefaultPeriod({
        now: new Date(2026, 3, 2, 12, 0, 0),
        previousHasSignal: false,
        currentHasSignal: true,
      }),
    ).toBe("current");
  });
});

describe("resolveBridgeCashflowPeriod", () => {
  it("forces current when previous is unavailable", () => {
    expect(
      resolveBridgeCashflowPeriod({
        stored: "previous",
        defaultPeriod: "previous",
        hasPrevious: false,
      }),
    ).toBe("current");
  });

  it("honors stored preference when previous exists", () => {
    expect(
      resolveBridgeCashflowPeriod({
        stored: "previous",
        defaultPeriod: "current",
        hasPrevious: true,
      }),
    ).toBe("previous");
  });

  it("falls back to the default without stored preference", () => {
    expect(
      resolveBridgeCashflowPeriod({
        stored: null,
        defaultPeriod: "current",
        hasPrevious: true,
      }),
    ).toBe("current");
  });
});

describe("month-scoped period preference", () => {
  it("serializes period@YYYY-MM", () => {
    expect(
      serializeBridgeCashflowPeriodPreference(
        "previous",
        bridgeCashflowPeriodAsOfKey(2026, 4),
      ),
    ).toBe("previous@2026-04");
  });

  it("reads preference only when asOf matches", () => {
    expect(
      parseBridgeCashflowPeriodPreference("previous@2026-04", "2026-04"),
    ).toBe("previous");
    expect(
      parseBridgeCashflowPeriodPreference("previous@2026-04", "2026-05"),
    ).toBeNull();
  });

  it("ignores legacy unscoped values so This can land again", () => {
    expect(
      parseBridgeCashflowPeriodPreference("previous", "2026-04"),
    ).toBeNull();
    expect(
      parseBridgeCashflowPeriodPreference("current", "2026-04"),
    ).toBeNull();
  });
});

describe("buildBridgeCashflowBarWidths", () => {
  it("scales income and expense to the larger value", () => {
    expect(
      buildBridgeCashflowBarWidths({
        incomeActual: 4000,
        expenseActual: 2000,
        expensePlanned: 0,
      }),
    ).toEqual({
      incomePct: 100,
      expensePct: 50,
      planPct: null,
    });
  });

  it("includes plan marker when planned exceeds actuals", () => {
    const bars = buildBridgeCashflowBarWidths({
      incomeActual: 1000,
      expenseActual: 500,
      expensePlanned: 2000,
    });
    expect(bars.planPct).toBe(100);
    expect(bars.expensePct).toBe(25);
    expect(bars.incomePct).toBe(50);
  });
});

describe("bridgeHouseholdActualsHref", () => {
  it("opens the month for Saldo and filters Einnahmen / Ausgaben", () => {
    expect(bridgeHouseholdActualsHref({ year: 2026, month: 10 })).toBe(
      "/budget/spend?year=2026&month=10",
    );
    expect(
      bridgeHouseholdActualsHref({ year: 2026, month: 10, flow: "income" }),
    ).toBe("/budget/spend?year=2026&month=10&flow=income");
    expect(
      bridgeHouseholdActualsHref({ year: 2026, month: 10, flow: "expense" }),
    ).toBe("/budget/spend?year=2026&month=10&flow=expense");
  });

  it("opens the calendar year when Top-Ausgabe follows the year chip", () => {
    expect(
      bridgeHouseholdActualsHref({
        year: 2026,
        month: "all",
        flow: "expense",
        category: "Projects",
      }),
    ).toBe("/budget/spend?year=2026&month=all&category=Projects&flow=expense");
  });

  it("opens a Top-Ausgabe category and keeps the household person", () => {
    expect(
      bridgeHouseholdActualsHref({
        year: 2026,
        month: 10,
        flow: "expense",
        category: "Rent",
        person: "me",
      }),
    ).toBe(
      "/budget/spend?year=2026&month=10&category=Rent&flow=expense&person=me",
    );
    expect(
      bridgeHouseholdActualsHref({
        year: 2026,
        month: 10,
        flow: "expense",
        category: "Childcare & School",
      }),
    ).toBe(
      "/budget/spend?year=2026&month=10&category=Childcare+%26+School&flow=expense",
    );
  });
});

describe("buildBridgeCashflowOverviewSnapshot", () => {
  const base = {
    year: 2026,
    month: 3,
    monthLabel: "Mar",
    hasHousehold: true,
    incomeActual: 6800,
    expenseActual: 4200,
    netActual: 2600,
    incomePlanned: 7000,
    expensePlanned: 5000,
    now: new Date(2026, 2, 15, 12, 0, 0),
  };

  it("returns null without household", () => {
    expect(
      buildBridgeCashflowOverviewSnapshot({
        ...base,
        hasHousehold: false,
      }),
    ).toBeNull();
  });

  it("returns empty status when actuals are zero", () => {
    const snap = buildBridgeCashflowOverviewSnapshot({
      ...base,
      incomeActual: 0,
      expenseActual: 0,
      netActual: 0,
    });
    expect(snap?.status).toBe("empty");
    expect(snap?.pace).toBeNull();
    expect(snap?.actualsHref).toBe("/budget/spend?year=2026&month=3");
  });

  it("returns active snapshot with open-month pace and hrefs", () => {
    const snap = buildBridgeCashflowOverviewSnapshot(base);
    expect(snap).not.toBeNull();
    expect(snap?.status).toBe("active");
    expect(snap?.monthClosed).toBe(false);
    expect(snap?.netActual).toBe(2600);
    expect(snap?.expenseSpentPct).toBeCloseTo(84, 0);
    expect(snap?.pace).toBe("tight"); // 84% spent vs ~48% calendar mid-March
    expect(snap?.planHref).toBe("/budget?year=2026");
    expect(snap?.bars.incomePct).toBeGreaterThan(snap?.bars.expensePct ?? 0);
  });

  it("uses closed pace for past months", () => {
    const snap = buildBridgeCashflowOverviewSnapshot({
      ...base,
      year: 2026,
      month: 2,
      monthLabel: "Feb",
      expenseActual: 4000,
      expensePlanned: 5000,
      now: new Date(2026, 2, 10, 12, 0, 0),
    });
    expect(snap?.monthClosed).toBe(true);
    expect(snap?.pace).toBe("comfortable"); // 80% of plan → under plan
  });

  it("refines open-month pace when local clock differs from build time", () => {
    const snap = buildBridgeCashflowOverviewSnapshot({
      ...base,
      year: 2026,
      month: 3,
      expenseActual: 500,
      expensePlanned: 5000,
      // Built as if still February — month still open mid-March on refine
      now: new Date(2026, 1, 15, 12, 0, 0),
    });
    expect(snap).not.toBeNull();
    if (!snap) return;
    // At build time (Feb), March is future → calendar 0, not closed
    expect(snap.monthClosed).toBe(false);
    const refined = refineBridgeCashflowSnapshotForNow(
      snap,
      new Date(2026, 2, 20, 12, 0, 0),
    );
    expect(refined.calendarElapsedPct).toBeCloseTo((20 / 31) * 100, 0);
    expect(refined.monthClosed).toBe(false);
    // 10% of plan vs ~65% calendar → comfortable
    expect(refined.pace).toBe("comfortable");
  });

  it("derives net when netActual is null", () => {
    const snap = buildBridgeCashflowOverviewSnapshot({
      ...base,
      netActual: null,
      incomeActual: 1000,
      expenseActual: 300,
    });
    expect(snap?.netActual).toBe(700);
  });

  it("preserves signed net when provided and uses magnitudes for bars", () => {
    const snap = buildBridgeCashflowOverviewSnapshot({
      ...base,
      incomeActual: 1000,
      expenseActual: -200, // refund-shaped input still signals activity
      netActual: -50,
    });
    expect(snap?.status).toBe("active");
    expect(snap?.netActual).toBe(-50);
    expect(snap?.expenseActual).toBe(200);
    expect(snap?.bars.expensePct).toBeGreaterThan(0);
  });
});

describe("buildBridgeCashflowOverviewPair", () => {
  const now = new Date(2026, 3, 3, 12, 0, 0); // April 3 → early month

  it("returns null without household", () => {
    expect(
      buildBridgeCashflowOverviewPair({
        hasHousehold: false,
        current: {
          year: 2026,
          month: 4,
          monthLabel: "Apr",
          incomeActual: 100,
          expenseActual: 50,
          netActual: 50,
          incomePlanned: 0,
          expensePlanned: 0,
        },
        previous: {
          year: 2026,
          month: 3,
          monthLabel: "Mar",
          incomeActual: 1000,
          expenseActual: 800,
          netActual: 200,
          incomePlanned: 0,
          expensePlanned: 0,
        },
        now,
      }),
    ).toBeNull();
  });

  it("exposes previous when last month has signal and still lands on This", () => {
    const pair = buildBridgeCashflowOverviewPair({
      hasHousehold: true,
      current: {
        year: 2026,
        month: 4,
        monthLabel: "Apr",
        incomeActual: 100,
        expenseActual: 50,
        netActual: 50,
        incomePlanned: 0,
        expensePlanned: 0,
      },
      previous: {
        year: 2026,
        month: 3,
        monthLabel: "Mar",
        incomeActual: 5000,
        expenseActual: 4000,
        netActual: 1000,
        incomePlanned: 5000,
        expensePlanned: 4500,
      },
      now,
    });
    expect(pair?.previous).not.toBeNull();
    expect(pair?.previous?.monthClosed).toBe(true);
    expect(pair?.defaultPeriod).toBe("current");
  });

  it("carries top spend on This and Last snapshots", () => {
    const pair = buildBridgeCashflowOverviewPair({
      hasHousehold: true,
      current: {
        year: 2026,
        month: 4,
        monthLabel: "Apr",
        incomeActual: 100,
        expenseActual: 50,
        netActual: 50,
        incomePlanned: 0,
        expensePlanned: 0,
        topExpenseCategory: "Groceries",
        topExpenseActual: 40,
        spendGravity: [
          { category: "Groceries", weightPct: 80, variance: 0 },
          { category: "Transport", weightPct: 20, variance: 0 },
        ],
      },
      previous: {
        year: 2026,
        month: 3,
        monthLabel: "Mar",
        incomeActual: 5000,
        expenseActual: 4000,
        netActual: 1000,
        incomePlanned: 5000,
        expensePlanned: 4500,
        topExpenseCategory: "Rent",
        topExpenseActual: 1800,
        spendGravity: [{ category: "Rent", weightPct: 100, variance: 0 }],
      },
      now,
    });
    expect(pair?.current.topExpenseCategory).toBe("Groceries");
    expect(pair?.current.topExpenseActual).toBe(40);
    expect(pair?.current.spendGravity[0]?.category).toBe("Groceries");
    expect(pair?.previous?.topExpenseCategory).toBe("Rent");
    expect(pair?.previous?.topExpenseActual).toBe(1800);
    expect(pair?.previous?.spendGravity).toEqual([
      { category: "Rent", weightPct: 100, variance: 0 },
    ]);
  });

  it("hides previous when last month has no actuals", () => {
    const pair = buildBridgeCashflowOverviewPair({
      hasHousehold: true,
      current: {
        year: 2026,
        month: 4,
        monthLabel: "Apr",
        incomeActual: 100,
        expenseActual: 50,
        netActual: 50,
        incomePlanned: 0,
        expensePlanned: 0,
      },
      previous: {
        year: 2026,
        month: 3,
        monthLabel: "Mar",
        incomeActual: 0,
        expenseActual: 0,
        netActual: 0,
        incomePlanned: 5000,
        expensePlanned: 4000,
      },
      now,
    });
    expect(pair?.previous).toBeNull();
    expect(pair?.defaultPeriod).toBe("current");
  });

  it("accepts null previous and defaults to current", () => {
    const pair = buildBridgeCashflowOverviewPair({
      hasHousehold: true,
      current: {
        year: 2026,
        month: 4,
        monthLabel: "Apr",
        incomeActual: 100,
        expenseActual: 50,
        netActual: 50,
        incomePlanned: 0,
        expensePlanned: 0,
      },
      previous: null,
      now,
    });
    expect(pair?.previous).toBeNull();
    expect(pair?.defaultPeriod).toBe("current");
  });

  it("lands on This mid-month even when only previous has signal", () => {
    const pair = buildBridgeCashflowOverviewPair({
      hasHousehold: true,
      current: {
        year: 2026,
        month: 4,
        monthLabel: "Apr",
        incomeActual: 0,
        expenseActual: 0,
        netActual: 0,
        incomePlanned: 5000,
        expensePlanned: 4000,
      },
      previous: {
        year: 2026,
        month: 3,
        monthLabel: "Mar",
        incomeActual: 5000,
        expenseActual: 4000,
        netActual: 1000,
        incomePlanned: 5000,
        expensePlanned: 4500,
      },
      now: new Date(2026, 3, 18, 12, 0, 0),
    });
    expect(pair?.previous).not.toBeNull();
    expect(pair?.defaultPeriod).toBe("current");
  });
});

describe("listBudgetPeriodsEndingAt / cashflow trend", () => {
  it("lists N months ending at asOf, oldest first", () => {
    expect(listBudgetPeriodsEndingAt(2026, 3, 4)).toEqual([
      { year: 2025, month: 12 },
      { year: 2026, month: 1 },
      { year: 2026, month: 2 },
      { year: 2026, month: 3 },
    ]);
  });

  it("builds a regular 6-month series when ≥2 months have signal", () => {
    const monthlyActuals = new Map([
      [
        bridgeCashflowTrendPeriodKey(2026, 1),
        { incomeActual: 5000, expenseActual: 3000 },
      ],
      [
        bridgeCashflowTrendPeriodKey(2026, 2),
        { incomeActual: 5000, expenseActual: 3200 },
      ],
      [
        bridgeCashflowTrendPeriodKey(2026, 3),
        { incomeActual: 5100, expenseActual: 2900 },
      ],
    ]);
    const points = buildBridgeCashflowTrendPoints({
      asOfYear: 2026,
      asOfMonth: 3,
      monthlyActuals,
      maxMonths: 3,
      formatLocale: "en-US",
    });
    expect(points).toHaveLength(3);
    expect(points[0]?.netActual).toBe(2000);
    expect(points[2]?.netActual).toBe(2200);
    expect(bridgeCashflowTrendDirection(points)).toBe("up");
  });

  it("derives spark direction from signal months only (ignores leading zeros)", () => {
    // Window: Oct…Mar; signal only in Jan (net 3k) then Mar (net 2k) — declining.
    // Full-window first/last would be 0 → 2k (“up”); signal-only is 3k → 2k (“down”).
    const monthlyActuals = new Map([
      [
        bridgeCashflowTrendPeriodKey(2026, 1),
        { incomeActual: 5000, expenseActual: 2000 },
      ],
      [
        bridgeCashflowTrendPeriodKey(2026, 3),
        { incomeActual: 5000, expenseActual: 3000 },
      ],
    ]);
    const points = buildBridgeCashflowTrendPoints({
      asOfYear: 2026,
      asOfMonth: 3,
      monthlyActuals,
      maxMonths: 6,
      formatLocale: "en-US",
    });
    expect(points).toHaveLength(6);
    expect(points[0]?.netActual).toBe(0);
    expect(points[points.length - 1]?.netActual).toBe(2000);
    expect(bridgeCashflowTrendDirection(points)).toBe("down");
  });

  it("returns empty when fewer than two months have signal", () => {
    const monthlyActuals = new Map([
      [
        bridgeCashflowTrendPeriodKey(2026, 3),
        { incomeActual: 5000, expenseActual: 3000 },
      ],
    ]);
    expect(
      buildBridgeCashflowTrendPoints({
        asOfYear: 2026,
        asOfMonth: 3,
        monthlyActuals,
        maxMonths: BRIDGE_CASHFLOW_TREND_MONTHS,
      }),
    ).toEqual([]);
  });

  it("detects narrative signal for MoM and top spend", () => {
    expect(hasBridgeCashflowNarrativeSignal(null)).toBe(false);
    expect(
      hasBridgeCashflowNarrativeSignal({
        year: 2026,
        month: 3,
        topExpenseCategory: null,
        topExpenseActual: null,
        monthOverMonthChip: "€50 better than last month",
      }),
    ).toBe(true);
    expect(
      hasBridgeCashflowNarrativeSignal({
        year: 2026,
        month: 3,
        topExpenseCategory: "Groceries",
        topExpenseActual: 420,
        monthOverMonthChip: null,
      }),
    ).toBe(true);
    expect(
      hasBridgeCashflowNarrativeSignal({
        year: 2026,
        month: 3,
        topExpenseCategory: "Groceries",
        topExpenseActual: 420,
        monthOverMonthChip: "€50 better",
        showMonthOverMonth: false,
      }),
    ).toBe(true);
    expect(
      hasBridgeCashflowNarrativeSignal({
        year: 2026,
        month: 3,
        topExpenseCategory: null,
        topExpenseActual: null,
        monthOverMonthChip: "€50 better",
        showMonthOverMonth: false,
      }),
    ).toBe(false);
  });
});

describe("buildBridgeCashflowTrendPlot", () => {
  const pad = BRIDGE_CASHFLOW_TREND_PAD;
  const plotH = BRIDGE_CASHFLOW_TREND_VIEW_H - pad.top - pad.bottom;

  function month(
    month: number,
    netActual: number,
    incomeActual = Math.max(0, netActual),
    expenseActual = Math.max(0, -netActual),
  ): BridgeCashflowTrendPoint {
    return {
      year: 2026,
      month,
      label: `M${month}`,
      incomeActual,
      expenseActual,
      netActual,
    };
  }

  it("returns null when fewer than two points", () => {
    expect(buildBridgeCashflowTrendPlot([])).toBeNull();
    expect(buildBridgeCashflowTrendPlot([month(3, 400)])).toBeNull();
  });

  it("grows gold bars up from the floor when every net is positive", () => {
    const plot = buildBridgeCashflowTrendPlot([
      month(1, 1000, 3000, 2000),
      month(2, 2000, 4000, 2000),
    ]);
    expect(plot).not.toBeNull();
    expect(plot?.zeroY).toBe(pad.top + plotH);
    expect(plot?.bars).toHaveLength(2);
    expect(plot?.bars[0]?.tone).toBe("gold");
    expect(plot?.bars[1]?.tone).toBe("gold");
    expect(plot?.bars[1]?.height).toBeCloseTo(plotH, 5);
    expect(plot?.bars[0]?.height).toBeCloseTo(plotH / 2, 5);
    expect(plot?.bars[1]?.y).toBeCloseTo(pad.top, 5);
  });

  it("grows muted bars down from the top when every net is negative", () => {
    const plot = buildBridgeCashflowTrendPlot([
      month(1, -800, 1000, 1800),
      month(2, -400, 1000, 1400),
    ]);
    expect(plot?.zeroY).toBe(pad.top);
    expect(plot?.bars[0]?.tone).toBe("muted");
    expect(plot?.bars[0]?.height).toBeCloseTo(plotH, 5);
    expect(plot?.bars[0]?.y).toBeCloseTo(pad.top, 5);
    expect(plot?.bars[1]?.height).toBeCloseTo(plotH / 2, 5);
  });

  it("marks the open calendar month as partial (frozen 2026-10-09)", () => {
    const plot = buildBridgeCashflowTrendPlot(
      [month(9, -200, 3000, 3200), month(10, -150, 2000, 2150)],
      undefined,
      undefined,
      undefined,
      { year: 2026, month: 10 },
    );
    expect(plot?.bars[0]?.tone).toBe("muted");
    expect(plot?.bars[1]?.tone).toBe("partial");
  });

  it("splits the plot at zero when nets change sign", () => {
    const plot = buildBridgeCashflowTrendPlot([
      month(1, 1000, 3000, 2000),
      month(2, -500, 1000, 1500),
    ]);
    expect(plot).not.toBeNull();
    const zeroY = plot?.zeroY ?? 0;
    expect(zeroY).toBeGreaterThan(pad.top);
    expect(zeroY).toBeLessThan(pad.top + plotH);
    expect(plot?.bars[0]?.tone).toBe("gold");
    expect(plot?.bars[1]?.tone).toBe("muted");
    expect((plot?.bars[0]?.y ?? 0) + (plot?.bars[0]?.height ?? 0)).toBeCloseTo(
      zeroY,
      5,
    );
    expect(plot?.bars[1]?.y).toBeCloseTo(zeroY, 5);
  });

  it("renders a muted tick for a zero-net month", () => {
    const plot = buildBridgeCashflowTrendPlot([
      month(1, 1000, 3000, 2000),
      month(2, 0, 2000, 2000),
    ]);
    const zero = plot?.bars[1];
    expect(zero?.tone).toBe("muted");
    expect(zero?.height).toBe(BRIDGE_CASHFLOW_TREND_ZERO_TICK);
    expect(zero?.netActual).toBe(0);
  });

  it("keeps one bar per month in a six-month window", () => {
    const points = [1, 2, 3, 4, 5, 6].map((m, i) =>
      month(m, i % 2 === 0 ? 400 : -200, 1200, i % 2 === 0 ? 800 : 1400),
    );
    const plot = buildBridgeCashflowTrendPlot(points);
    expect(plot?.bars).toHaveLength(6);
    expect(plot?.bars.map((bar) => bar.month)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("picks the nearest bar for hover x", () => {
    const plot = buildBridgeCashflowTrendPlot([
      month(1, 400, 1200, 800),
      month(2, -200, 1000, 1200),
      month(3, 100, 1100, 1000),
    ]);
    const bars = plot?.bars ?? [];
    const first = bars[0];
    const lastBar = bars[2];
    expect(nearestBridgeCashflowTrendBarIndex([], 10)).toBeNull();
    expect(first).toBeDefined();
    expect(lastBar).toBeDefined();
    if (!first || !lastBar) return;
    expect(nearestBridgeCashflowTrendBarIndex(bars, first.hitX + 1)).toBe(0);
    expect(
      nearestBridgeCashflowTrendBarIndex(
        bars,
        lastBar.hitX + lastBar.hitWidth - 1,
      ),
    ).toBe(2);
  });
});

describe("cashflow trend windows", () => {
  function point(
    year: number,
    month: number,
    net: number,
  ): BridgeCashflowTrendPoint {
    const income = net >= 0 ? 1000 + net : 1000;
    const expense = net >= 0 ? 1000 : 1000 - net;
    return {
      year,
      month,
      label: `M${month}`,
      incomeActual: income,
      expenseActual: expense,
      netActual: income - expense,
    };
  }

  it("slices trailing 6m and calendar-year actuals from a 12-month payload", () => {
    const points = [
      point(2025, 10, 100),
      point(2025, 11, 120),
      point(2025, 12, 80),
      point(2026, 1, 200),
      point(2026, 2, -50),
      point(2026, 3, 40),
    ];
    const six = sliceBridgeCashflowTrendPoints(points, "6m");
    const year = sliceBridgeCashflowTrendPoints(points, "year");
    expect(six).toHaveLength(6);
    expect(six[0]?.year).toBe(2025);
    expect(year.map((p) => p.month)).toEqual([1, 2, 3]);
    expect(listBridgeCashflowTrendWindows(points)).toEqual(["6m", "year"]);
  });

  it("hides the year chip when it shows the same signal months as 6m", () => {
    const points = [point(2026, 8, 100), point(2026, 9, 80)];
    expect(listBridgeCashflowTrendWindows(points)).toEqual(["6m"]);
    expect(resolveBridgeCashflowTrendWindow("year", ["6m"])).toBe("6m");
  });

  it("hides the year chip when the calendar year has fewer than two signal months", () => {
    const points = [
      point(2025, 10, 100),
      point(2025, 11, 80),
      {
        year: 2026,
        month: 1,
        label: "M1",
        incomeActual: 0,
        expenseActual: 0,
        netActual: 0,
      },
    ];
    expect(listBridgeCashflowTrendWindows(points)).toEqual(["6m"]);
    expect(resolveBridgeCashflowTrendWindow("year", ["6m"])).toBe("6m");
  });

  it("defaults to 12 months on the builder payload", () => {
    expect(BRIDGE_CASHFLOW_TREND_YEAR_MONTHS).toBe(12);
    expect(BRIDGE_CASHFLOW_TREND_MONTHS).toBe(6);
  });
});

describe("bridgeCashflowTrendBarTone / caption", () => {
  it("maps signed net to gold, muted, or partial", () => {
    expect(bridgeCashflowTrendBarTone(12)).toBe("gold");
    expect(bridgeCashflowTrendBarTone(-0.4)).toBe("muted");
    expect(bridgeCashflowTrendBarTone(0)).toBe("muted");
    expect(bridgeCashflowTrendBarTone(Number.NaN)).toBe("muted");
    expect(bridgeCashflowTrendBarTone(-50, { partial: true })).toBe("partial");
  });

  it("joins month label and signed net for hover/focus", () => {
    expect(bridgeCashflowTrendBarCaption("Mär", "+1.200,00 €")).toBe(
      "Mär +1.200,00 €",
    );
    expect(bridgeCashflowTrendBarCaption("  ", "−80,00 €")).toBe("−80,00 €");
  });
});

describe("buildBridgeCashflowYtdSnapshot", () => {
  it("sums Jan…throughMonth nets and counts signal months", () => {
    const monthlyActuals = new Map([
      [
        bridgeCashflowTrendPeriodKey(2026, 1),
        { incomeActual: 5000, expenseActual: 3000, expensePlanned: 3500 },
      ],
      [
        bridgeCashflowTrendPeriodKey(2026, 2),
        { incomeActual: 5000, expenseActual: 4000, expensePlanned: 3500 },
      ],
      [
        bridgeCashflowTrendPeriodKey(2026, 3),
        { incomeActual: 5100, expenseActual: 2900, expensePlanned: 3500 },
      ],
    ]);
    const ytd = buildBridgeCashflowYtdSnapshot({
      year: 2026,
      throughMonth: 3,
      monthlyActuals,
    });
    expect(ytd).toMatchObject({
      year: 2026,
      throughMonth: 3,
      incomeActual: 15100,
      expenseActual: 9900,
      netActual: 5200,
      expensePlanned: 10500,
      // 9900/10500 ≈ 94.286 → spendProgressPct
      monthsWithSignal: 3,
      href: "/budget/spend?year=2026",
    });
    expect(ytd?.expenseSpentPct).toBeCloseTo((9900 / 10500) * 100, 5);
    expect(shouldShowBridgeCashflowYtd(ytd)).toBe(true);
  });

  it("leaves expenseSpentPct null when there is no YTD expense plan", () => {
    const ytd = buildBridgeCashflowYtdSnapshot({
      year: 2026,
      throughMonth: 2,
      monthlyActuals: new Map([
        [
          bridgeCashflowTrendPeriodKey(2026, 1),
          { incomeActual: 4000, expenseActual: 2000 },
        ],
        [
          bridgeCashflowTrendPeriodKey(2026, 2),
          { incomeActual: 4000, expenseActual: 2100 },
        ],
      ]),
    });
    expect(ytd?.expensePlanned).toBe(0);
    expect(ytd?.expenseSpentPct).toBeNull();
  });

  it("returns null without YTD signal", () => {
    expect(
      buildBridgeCashflowYtdSnapshot({
        year: 2026,
        throughMonth: 3,
        monthlyActuals: new Map(),
      }),
    ).toBeNull();
  });

  it("hides YTD when fewer than two months have signal (January)", () => {
    const ytd = buildBridgeCashflowYtdSnapshot({
      year: 2026,
      throughMonth: 1,
      monthlyActuals: new Map([
        [
          bridgeCashflowTrendPeriodKey(2026, 1),
          { incomeActual: 4000, expenseActual: 2500, expensePlanned: 3000 },
        ],
      ]),
    });
    expect(ytd?.netActual).toBe(1500);
    expect(ytd?.expenseSpentPct).toBeCloseTo((2500 / 3000) * 100, 5);
    expect(shouldShowBridgeCashflowYtd(ytd)).toBe(false);
  });

  it("hides YTD when only one signal month exists later in the year", () => {
    // February asOf, only January logged — YTD equals that single month Net.
    const ytd = buildBridgeCashflowYtdSnapshot({
      year: 2026,
      throughMonth: 2,
      monthlyActuals: new Map([
        [
          bridgeCashflowTrendPeriodKey(2026, 1),
          { incomeActual: 4000, expenseActual: 2500 },
        ],
      ]),
    });
    expect(ytd?.monthsWithSignal).toBe(1);
    expect(ytd?.netActual).toBe(1500);
    expect(shouldShowBridgeCashflowYtd(ytd)).toBe(false);
  });
});

describe("resolveBridgeCashflowTopSpendTile / showTopSpendTile", () => {
  const narrative = {
    year: 2026,
    month: 3,
    topExpenseCategory: "Groceries",
    topExpenseActual: 420,
    monthOverMonthChip: null,
  };

  it("returns category + amount when the month has a leader", () => {
    expect(resolveBridgeCashflowTopSpendTile(narrative)).toEqual({
      category: "Groceries",
      amount: 420,
    });
  });

  it("returns null without a positive amount or category", () => {
    expect(
      resolveBridgeCashflowTopSpendTile({
        ...narrative,
        topExpenseCategory: null,
      }),
    ).toBeNull();
    expect(
      resolveBridgeCashflowTopSpendTile({
        ...narrative,
        topExpenseActual: 0,
      }),
    ).toBeNull();
    expect(resolveBridgeCashflowTopSpendTile(null)).toBeNull();
  });

  it("shows the tile for This and Last when that month has a leader", () => {
    expect(bridgeCashflowShowTopSpendTile(narrative)).toBe(true);
    expect(
      bridgeCashflowShowTopSpendTile({
        topExpenseCategory: "Rent",
        topExpenseActual: 1200,
      }),
    ).toBe(true);
    expect(
      bridgeCashflowShowTopSpendTile({
        ...narrative,
        topExpenseCategory: null,
        topExpenseActual: null,
      }),
    ).toBe(false);
  });
});
