/**
 * Haushalts-Geldfluss glance truth — frozen as-of 2026-10-09.
 */
import { describe, expect, it } from "vitest";

import {
  bridgeCashflowNetToneClass,
  filterTransactionsThroughDay,
  formatSavingsRateGlanceText,
  priorMonthSameDayNet,
  resolvePlanMeterState,
  resolveSavingsRateGlance,
  SAVINGS_RATE_LOW_INCOME_SHARE,
  summarizeGlanceCashFlowThroughDay,
} from "@/lib/captain/bridge/bridge-cashflow-glance-truth-shared";
import { CAPTAIN_STATUS_POSITIVE_TEXT } from "@/lib/captain/core/ui-classes-shared";

const AS_OF = new Date("2026-10-09T12:00:00+02:00");
const AS_OF_DAY = 9;

describe("bridgeCashflowNetToneClass", () => {
  it("keeps open-month negative saldo neutral (not crimson)", () => {
    expect(bridgeCashflowNetToneClass(-420, false)).toBe(
      "text-muted-foreground",
    );
    expect(AS_OF.getUTCFullYear()).toBe(2026);
  });

  it("uses crimson only for a closed month with negative saldo", () => {
    expect(bridgeCashflowNetToneClass(-420, true)).toBe("captain-text-crimson");
  });

  it("keeps positive saldo green whether open or closed", () => {
    expect(bridgeCashflowNetToneClass(120, false)).toBe(
      CAPTAIN_STATUS_POSITIVE_TEXT,
    );
    expect(bridgeCashflowNetToneClass(120, true)).toBe(
      CAPTAIN_STATUS_POSITIVE_TEXT,
    );
  });
});

describe("resolveSavingsRateGlance", () => {
  it("keeps the signed rate when income is not extremely low vs spend", () => {
    // income 1000, spend 2990 → rate −199; income/spend ≈ 0.33 > 0.25
    const glance = resolveSavingsRateGlance({
      rate: -199.1,
      income90: 1000,
      consumption90: 2990,
    });
    expect(glance).toEqual({
      kind: "rate",
      rate: -199.1,
      fractionDigits: 0,
    });
    expect(glance.kind).toBe("rate");
    if (glance.kind !== "rate") return;
    // protectNumericDisplay inserts a word-joiner after the optical minus.
    expect(formatSavingsRateGlanceText(glance, "de-DE")).toBe(
      "−\u2060199\u00a0%",
    );
  });

  it("replaces extreme low-income rates with a spend×income fact", () => {
    // income 100, spend 500 → income/spend = 0.2 < 0.25
    expect(100 / 500).toBeLessThan(SAVINGS_RATE_LOW_INCOME_SHARE);
    expect(
      resolveSavingsRateGlance({
        rate: -400,
        income90: 100,
        consumption90: 500,
      }),
    ).toEqual({ kind: "spend_multiple", multiple: 5 });
  });

  it("uses one decimal below |100| and drops four-digit noise", () => {
    expect(
      resolveSavingsRateGlance({
        rate: 12.34,
        income90: 2000,
        consumption90: 1750,
      }),
    ).toEqual({ kind: "rate", rate: 12.34, fractionDigits: 1 });
    expect(
      formatSavingsRateGlanceText(
        { kind: "rate", rate: 12.34, fractionDigits: 1 },
        "de-DE",
      ),
    ).toBe("12,3\u00a0%");
    expect(
      resolveSavingsRateGlance({
        rate: -7257.7,
        income90: 10,
        consumption90: 20,
      }),
    ).toEqual({ kind: "empty" });
  });
});

describe("resolvePlanMeterState", () => {
  it("places a pace tick at elapsed share and warns when spend is ahead", () => {
    // 9 Oct 2026 → day 9 of 31 ≈ 29%
    const elapsed = (AS_OF_DAY / 31) * 100;
    const ahead = resolvePlanMeterState({
      spentPct: 55,
      calendarElapsedPct: elapsed,
      monthClosed: false,
    });
    expect(ahead.pacePct).toBeCloseTo(elapsed, 5);
    expect(ahead.tone).toBe("warning");
    expect(ahead.fillPct).toBe(55);

    const onPace = resolvePlanMeterState({
      spentPct: 20,
      calendarElapsedPct: elapsed,
      monthClosed: false,
    });
    expect(onPace.tone).toBe("neutral");
  });

  it("omits the pace tick on a closed month", () => {
    expect(
      resolvePlanMeterState({
        spentPct: 95,
        calendarElapsedPct: 100,
        monthClosed: true,
      }),
    ).toEqual({ fillPct: 95, pacePct: null, tone: "neutral" });
  });
});

describe("priorMonthSameDayNet (MTD compare)", () => {
  it("sums the prior month through the same day-of-month", () => {
    const rows = [
      {
        date: "2026-09-03",
        flow: "income" as const,
        amount: 3000,
      },
      {
        date: "2026-09-08",
        flow: "expense" as const,
        amount: 1200,
      },
      {
        date: "2026-09-15",
        flow: "expense" as const,
        amount: 800,
      },
      {
        date: "2026-10-02",
        flow: "expense" as const,
        amount: 50,
      },
    ];
    const through = filterTransactionsThroughDay(rows, 2026, 9, AS_OF_DAY);
    expect(through.map((r) => r.date)).toEqual(["2026-09-03", "2026-09-08"]);
    expect(priorMonthSameDayNet(rows, 2026, 9, AS_OF_DAY)).toBe(1800);
  });

  it("drops later days, internal transfers, and split identity rows", () => {
    const rows = [
      {
        date: "2026-10-02",
        flow: "income" as const,
        amount: 1000,
        category: "Salary",
      },
      {
        date: "2026-10-04",
        flow: "expense" as const,
        amount: 200,
        category: "Groceries",
      },
      {
        date: "2026-10-05",
        flow: "expense" as const,
        amount: 9000,
        category: "Account transfer",
      },
      {
        date: "2026-10-06",
        flow: "expense" as const,
        amount: 400,
        category: "Rent",
        splitRole: "identity" as const,
      },
      {
        date: "2026-10-20",
        flow: "expense" as const,
        amount: 500,
        category: "Rent",
      },
    ];
    expect(summarizeGlanceCashFlowThroughDay(rows, 2026, 10, 12)).toEqual({
      incomeActual: 1000,
      expenseActual: 200,
      netActual: 800,
    });
  });

  it("returns null when the prior window has no bookings", () => {
    expect(priorMonthSameDayNet([], 2026, 9, AS_OF_DAY)).toBeNull();
    expect(
      priorMonthSameDayNet(
        [{ date: "2026-08-01", flow: "expense", amount: 10 }],
        2026,
        9,
        AS_OF_DAY,
      ),
    ).toBeNull();
  });
});
