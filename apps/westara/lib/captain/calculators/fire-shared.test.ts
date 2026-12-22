import { describe, expect, it } from "vitest";

import {
  computeFire,
  EMPTY_FIRE_FEE_BREAKDOWN,
  FIRE_MAX_YEARS,
  FIRE_TOP_ACCOUNTS,
  type FireInputs,
  fireFeeSharePct,
  fireFeeWindowYears,
  fireReserveMonths,
  splitFireTopAccounts,
  summarizeFireCash,
  summarizeFireFees,
  summarizeFireSpend,
} from "@/lib/captain/calculators/fire-shared";

const BASE: FireInputs = {
  wealth: 100_000,
  annualSpend: 40_000,
  monthlySaving: 1_000,
  withdrawalRatePct: 4,
  realReturnPct: null,
  targetYears: null,
};

function ok(inputs: Partial<FireInputs>) {
  const result = computeFire({ ...BASE, ...inputs });
  if (result.kind !== "ok") throw new Error(`expected ok, got ${result.kind}`);
  return result;
}

describe("computeFire", () => {
  it("target is yearly spend divided by the withdrawal rate", () => {
    const result = ok({});
    expect(result.targetWealth).toBeCloseTo(1_000_000, 6);
    expect(result.gap).toBeCloseTo(900_000, 6);
    expect(result.reached).toBe(false);
  });

  it("flat pace: years are gap ÷ yearly saving", () => {
    const result = ok({ wealth: 400_000, monthlySaving: 2_500 });
    // gap 600 000 / 30 000 per year = 20 years
    expect(result.years).toBeCloseTo(20, 6);
  });

  it("with a real return the target is reached sooner than flat", () => {
    const flat = ok({ wealth: 400_000, monthlySaving: 2_500 });
    const grown = ok({
      wealth: 400_000,
      monthlySaving: 2_500,
      realReturnPct: 3,
    });
    expect(grown.years).not.toBeNull();
    expect(grown.years as number).toBeLessThan(flat.years as number);
    // closed form check: W(1+i)^n + S((1+i)^n-1)/i ≈ T
    const i = 1.03 ** (1 / 12) - 1;
    const n = (grown.years as number) * 12;
    const end = 400_000 * (1 + i) ** n + (2_500 * ((1 + i) ** n - 1)) / i;
    expect(end).toBeCloseTo(1_000_000, 0);
  });

  it("reached: gap 0, years 0", () => {
    const result = ok({ wealth: 1_200_000 });
    expect(result.reached).toBe(true);
    expect(result.gap).toBe(0);
    expect(result.years).toBe(0);
  });

  it("no saving and no return: never reached (null years, not capped)", () => {
    const result = ok({ monthlySaving: 0 });
    expect(result.years).toBeNull();
    expect(result.beyondMaxYears).toBe(false);
  });

  it("empty saving counts as zero, not as an error", () => {
    const result = ok({ monthlySaving: null });
    expect(result.years).toBeNull();
  });

  it("caps years beyond the maximum", () => {
    const result = ok({ wealth: 0, monthlySaving: 10 });
    expect(result.years).toBeNull();
    expect(result.beyondMaxYears).toBe(true);
    expect(FIRE_MAX_YEARS).toBe(100);
  });

  it("negative return still reaches a target below what the saving holds", () => {
    // Wealth levels off near 1 000 / |i| ≈ 1.19 M; 300 k is passed on the way.
    const result = ok({
      wealth: 0,
      monthlySaving: 1_000,
      realReturnPct: -1,
      annualSpend: 12_000,
    });
    expect(result.targetWealth).toBeCloseTo(300_000, 6);
    const i = 0.99 ** (1 / 12) - 1;
    const months =
      Math.log((300_000 + 1_000 / i) / (1_000 / i)) / Math.log(1 + i);
    expect(result.years).toBeCloseTo(months / 12, 6);
    // ≈ 345 months: ln(0.749) / ln(1 + i).
    expect(result.years).toBeGreaterThan(28);
    expect(result.years).toBeLessThan(29);
  });

  it("negative return with wealth above the saving level never climbs", () => {
    // 2 M decays toward ≈ 1.19 M, so a 3 M target is never reached.
    const result = ok({
      wealth: 2_000_000,
      monthlySaving: 1_000,
      realReturnPct: -1,
      annualSpend: 120_000,
    });
    expect(result.years).toBeNull();
    expect(result.beyondMaxYears).toBe(false);
  });

  it("negative return with too little saving never reaches the target", () => {
    const result = ok({ monthlySaving: 100, realReturnPct: -5 });
    expect(result.years).toBeNull();
  });

  it("monthly needed for a horizon (flat)", () => {
    const result = ok({ wealth: 400_000, targetYears: 10 });
    // 600 000 over 120 months
    expect(result.monthlyNeeded).toBeCloseTo(5_000, 6);
  });

  it("monthly needed for a horizon (with return) closes the gap", () => {
    const result = ok({ wealth: 400_000, targetYears: 10, realReturnPct: 3 });
    const i = 1.03 ** (1 / 12) - 1;
    const n = 120;
    const s = result.monthlyNeeded as number;
    const end = 400_000 * (1 + i) ** n + (s * ((1 + i) ** n - 1)) / i;
    expect(end).toBeCloseTo(1_000_000, 0);
    expect(s).toBeLessThan(5_000);
  });

  it("monthly needed is 0 once reached, null without a horizon", () => {
    expect(ok({ wealth: 2_000_000, targetYears: 5 }).monthlyNeeded).toBe(0);
    expect(ok({}).monthlyNeeded).toBeNull();
  });

  it("wealth growth alone can reach the target with zero saving", () => {
    const result = ok({ wealth: 800_000, monthlySaving: 0, realReturnPct: 3 });
    expect(result.years).not.toBeNull();
    expect(result.years as number).toBeGreaterThan(0);
  });

  it("has no default withdrawal rate", () => {
    const result = computeFire({ ...BASE, withdrawalRatePct: null });
    expect(result).toEqual({ kind: "incomplete", issues: ["rate_missing"] });
  });

  it("rejects a zero, negative or too-high withdrawal rate", () => {
    for (const rate of [0, -1, 25]) {
      const result = computeFire({ ...BASE, withdrawalRatePct: rate });
      expect(result).toEqual({
        kind: "incomplete",
        issues: ["rate_out_of_range"],
      });
    }
  });

  it("needs a yearly spend", () => {
    for (const annualSpend of [null, 0, -100]) {
      const result = computeFire({ ...BASE, annualSpend });
      expect(result.kind).toBe("incomplete");
      if (result.kind === "incomplete") {
        expect(result.issues).toContain("spend_missing");
      }
    }
  });

  it("rejects an out-of-range return and horizon", () => {
    const result = computeFire({
      ...BASE,
      realReturnPct: 40,
      targetYears: 0,
    });
    expect(result).toEqual({
      kind: "incomplete",
      issues: ["return_out_of_range", "target_years_out_of_range"],
    });
  });
});

describe("summarizeFireSpend", () => {
  const current = { year: 2026, month: 12 };

  it("averages closed months only and skips the running month", () => {
    const summary = summarizeFireSpend(
      [
        { year: 2026, month: 9, expense: 3_000, income: 5_000 },
        { year: 2026, month: 10, expense: 2_000, income: 5_000 },
        { year: 2026, month: 11, expense: 4_000, income: 5_000 },
        { year: 2026, month: 12, expense: 99_000, income: 0 },
      ],
      current,
    );
    expect(summary).toEqual({
      months: 3,
      avgMonthlyExpense: 3_000,
      avgMonthlyIncome: 5_000,
    });
  });

  it("uses the last 12 months across the year boundary", () => {
    const points = [];
    for (let m = 1; m <= 12; m++) {
      points.push({ year: 2025, month: m, expense: 1_000, income: 0 });
      points.push({ year: 2026, month: m, expense: 2_000, income: 0 });
    }
    // window Dec 2025 … Nov 2026: one month at 1 000, eleven at 2 000
    const summary = summarizeFireSpend(points, current);
    expect(summary.months).toBe(12);
    expect(summary.avgMonthlyExpense).toBeCloseTo((1_000 + 11 * 2_000) / 12, 6);
  });

  it("skips empty months instead of averaging them as zero", () => {
    const summary = summarizeFireSpend(
      [
        { year: 2026, month: 3, expense: 1_000, income: 0 },
        { year: 2026, month: 4, expense: 0, income: 0 },
        { year: 2026, month: 5, expense: 1_000, income: 0 },
        { year: 2026, month: 6, expense: 1_000, income: 0 },
      ],
      current,
    );
    expect(summary.months).toBe(3);
    expect(summary.avgMonthlyExpense).toBe(1_000);
  });

  it("returns no average below the minimum months", () => {
    const summary = summarizeFireSpend(
      [{ year: 2026, month: 11, expense: 1_000, income: 2_000 }],
      current,
    );
    expect(summary).toEqual({
      months: 1,
      avgMonthlyExpense: null,
      avgMonthlyIncome: null,
    });
  });

  it("sums several rows of the same month and ignores negatives", () => {
    const summary = summarizeFireSpend(
      [
        { year: 2026, month: 9, expense: 500, income: 0 },
        { year: 2026, month: 9, expense: 500, income: 0 },
        { year: 2026, month: 10, expense: -50, income: 1_000 },
        { year: 2026, month: 11, expense: 1_000, income: Number.NaN },
      ],
      current,
      12,
      1,
    );
    expect(summary.months).toBe(3);
    expect(summary.avgMonthlyExpense).toBeCloseTo(2_000 / 3, 6);
    expect(summary.avgMonthlyIncome).toBeCloseTo(1_000 / 3, 6);
  });
});

describe("fireReserveMonths", () => {
  it("divides cash by monthly spend", () => {
    expect(fireReserveMonths(12_000, 3_000)).toBe(4);
  });
  it("counts negative cash as zero months", () => {
    expect(fireReserveMonths(-500, 3_000)).toBe(0);
  });
  it("is null without spend", () => {
    expect(fireReserveMonths(12_000, null)).toBeNull();
    expect(fireReserveMonths(12_000, 0)).toBeNull();
  });
});

describe("fireFeeSharePct", () => {
  it("fees over invested value in percent", () => {
    expect(fireFeeSharePct(500, 100_000)).toBeCloseTo(0.5, 6);
  });
  it("is null without invested value", () => {
    expect(fireFeeSharePct(500, 0)).toBeNull();
  });
  it("counts negative fees as zero", () => {
    expect(fireFeeSharePct(-20, 100_000)).toBe(0);
  });
});

describe("summarizeFireFees", () => {
  const row = (
    kind: "trade" | "booking",
    accountId: string,
    amount: number,
    accountName: string | null = accountId.toUpperCase(),
  ) => ({ kind, accountId, accountName, amount });

  it("splits trade fees from fee bookings and the parts add up", () => {
    const { total, breakdown } = summarizeFireFees([
      row("trade", "a", 5),
      row("trade", "b", 2.5),
      row("booking", "a", 12),
    ]);
    expect(total).toBe(19.5);
    expect(breakdown.trades).toBe(7.5);
    expect(breakdown.tradeCount).toBe(2);
    expect(breakdown.bookings).toBe(12);
    expect(breakdown.bookingCount).toBe(1);
    expect(breakdown.trades + breakdown.bookings).toBe(total);
  });

  it("lists the three largest accounts and folds the rest", () => {
    const { breakdown } = summarizeFireFees([
      row("trade", "a", 1),
      row("trade", "b", 9),
      row("booking", "c", 4),
      row("trade", "d", 6),
      row("trade", "e", 2),
    ]);
    expect(breakdown.accounts.map((a) => a.accountId)).toEqual(["b", "d", "c"]);
    expect(breakdown.accounts).toHaveLength(FIRE_TOP_ACCOUNTS);
    expect(breakdown.otherAccountCount).toBe(2);
    expect(breakdown.otherAccountsAmount).toBe(3);
  });

  it("skips zero and negative rows and names an account without a name", () => {
    const { total, breakdown } = summarizeFireFees([
      row("trade", "a", 0),
      row("booking", "b", -3),
      row("booking", "c", 4, null),
    ]);
    expect(total).toBe(4);
    expect(breakdown.bookingCount).toBe(1);
    expect(breakdown.accounts).toEqual([
      { accountId: "c", name: "—", amount: 4 },
    ]);
  });

  it("is empty without fees", () => {
    expect(summarizeFireFees([])).toEqual({
      total: 0,
      breakdown: EMPTY_FIRE_FEE_BREAKDOWN,
    });
  });
});

describe("fireFeeWindowYears", () => {
  it("lists the calendar years a 12-month window touches, newest first", () => {
    expect(fireFeeWindowYears("2025-12-08", "2026-12-07")).toEqual([
      2026, 2025,
    ]);
    expect(fireFeeWindowYears("2026-01-01", "2026-12-31")).toEqual([2026]);
  });

  it("returns nothing for a broken window", () => {
    expect(fireFeeWindowYears("2027-01-01", "2026-12-31")).toEqual([]);
    expect(fireFeeWindowYears("", "2026-12-31")).toEqual([]);
  });
});

describe("splitFireTopAccounts", () => {
  const entry = (id: string, amount: number, name = id) => ({
    accountId: id,
    name,
    amount,
  });

  it("returns an empty split for no entries", () => {
    expect(splitFireTopAccounts([])).toEqual({
      accounts: [],
      otherAccountCount: 0,
      otherAccountsAmount: 0,
    });
  });

  it("shows the largest positive accounts and folds the rest", () => {
    const split = splitFireTopAccounts([
      entry("a", 10),
      entry("b", 40),
      entry("c", 30),
      entry("d", 20),
      entry("e", 5),
    ]);
    expect(split.accounts.map((a) => a.accountId)).toEqual(["b", "c", "d"]);
    expect(split.accounts).toHaveLength(FIRE_TOP_ACCOUNTS);
    expect(split.otherAccountCount).toBe(2);
    expect(split.otherAccountsAmount).toBe(15);
  });

  it("drops zero amounts and never shows a negative account on its own", () => {
    const split = splitFireTopAccounts([
      entry("a", 0),
      entry("b", -25),
      entry("c", 100),
    ]);
    expect(split.accounts.map((a) => a.accountId)).toEqual(["c"]);
    expect(split.otherAccountCount).toBe(1);
    expect(split.otherAccountsAmount).toBe(-25);
  });

  it("breaks equal amounts by name", () => {
    const split = splitFireTopAccounts([
      entry("x", 10, "Zeta"),
      entry("y", 10, "Alpha"),
    ]);
    expect(split.accounts.map((a) => a.name)).toEqual(["Alpha", "Zeta"]);
  });
});

describe("summarizeFireCash", () => {
  it("names accounts, falls back for unknown names and skips empty cash", () => {
    const split = summarizeFireCash(
      {
        a: { cash: 1200 },
        b: { cash: 300 },
        c: {},
        d: { cash: Number.NaN },
      },
      new Map([["a", "  Tagesgeld  "]]),
    );
    expect(split.accounts).toEqual([
      { accountId: "a", name: "Tagesgeld", amount: 1200 },
      { accountId: "b", name: "—", amount: 300 },
    ]);
    expect(split.otherAccountCount).toBe(0);
  });

  it("sums to the cash total when accounts are folded", () => {
    const marks = {
      a: { cash: 1 },
      b: { cash: 2 },
      c: { cash: 3 },
      d: { cash: 4 },
    };
    const split = summarizeFireCash(marks, new Map());
    const shown = split.accounts.reduce((sum, a) => sum + a.amount, 0);
    expect(shown + split.otherAccountsAmount).toBe(10);
    expect(split.otherAccountCount).toBe(1);
  });
});
