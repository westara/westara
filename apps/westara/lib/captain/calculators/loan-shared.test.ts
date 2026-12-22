import { describe, expect, it } from "vitest";

import {
  annuityPayment,
  computeLoan,
  LOAN_MAX_YEARS,
  type LoanInputs,
  loanMonthlyRate,
  loanMonthsForPayment,
} from "@/lib/captain/calculators/loan-shared";

const base: LoanInputs = {
  principal: 200_000,
  ratePct: 4,
  mode: "term",
  termYears: 30,
  monthlyPayment: null,
  fixedYears: null,
};

function ok(inputs: LoanInputs) {
  const result = computeLoan(inputs);
  if (result.kind !== "ok") {
    throw new Error(`expected ok, got ${result.issues.join(", ")}`);
  }
  return result;
}

describe("annuityPayment", () => {
  it("matches the closed form for 200,000 at 4 % over 30 years", () => {
    expect(annuityPayment(200_000, loanMonthlyRate(4), 360)).toBeCloseTo(
      954.8305909309076,
      9,
    );
  });

  it("matches the old Partner Portal EMI (12,500 at 7 % over 5 years)", () => {
    expect(annuityPayment(12_500, loanMonthlyRate(7), 60)).toBeCloseTo(
      247.51498175436834,
      9,
    );
  });

  it("repays in equal parts at 0 % (the portal returned NaN)", () => {
    const payment = annuityPayment(12_500, 0, 60);
    expect(Number.isNaN(payment)).toBe(false);
    expect(payment).toBeCloseTo(12_500 / 60, 9);
  });

  it("is 0 without a principal or a term", () => {
    expect(annuityPayment(0, 0.01, 60)).toBe(0);
    expect(annuityPayment(1000, 0.01, 0)).toBe(0);
  });
});

describe("loanMonthsForPayment", () => {
  it("rounds a partial last month up", () => {
    // Exact: 176.63 months.
    expect(loanMonthsForPayment(200_000, loanMonthlyRate(4), 1500)).toBe(177);
  });

  it("is null when the payment does not cover the interest", () => {
    const rate = loanMonthlyRate(4);
    expect(loanMonthsForPayment(200_000, rate, 200_000 * rate)).toBeNull();
    expect(loanMonthsForPayment(200_000, rate, 100)).toBeNull();
  });

  it("divides plainly at 0 %", () => {
    expect(loanMonthsForPayment(1200, 0, 100)).toBe(12);
    expect(loanMonthsForPayment(1250, 0, 100)).toBe(13);
  });
});

describe("computeLoan — term mode", () => {
  it("returns payment, months, total interest and a yearly schedule", () => {
    const result = ok(base);
    expect(result.monthlyPayment).toBeCloseTo(954.83059, 4);
    expect(result.months).toBe(360);
    expect(result.totalInterest).toBeCloseTo(143_739.0127, 2);
    expect(result.totalPaid).toBeCloseTo(343_739.0127, 2);
    expect(result.rows).toHaveLength(30);
    expect(result.rows.at(-1)?.balance).toBe(0);
    const repaid = result.rows.reduce((sum, row) => sum + row.repayment, 0);
    expect(repaid).toBeCloseTo(200_000, 4);
    for (const row of result.rows) {
      expect(row.payment).toBeCloseTo(row.interest + row.repayment, 6);
    }
  });

  it("interest falls and repayment rises year over year", () => {
    const { rows } = ok(base);
    for (let i = 1; i < rows.length; i += 1) {
      const prev = rows[i - 1];
      const row = rows[i];
      if (!prev || !row) continue;
      expect(row.interest).toBeLessThan(prev.interest);
      expect(row.repayment).toBeGreaterThan(prev.repayment);
    }
  });

  it("shows the balance and interest after a fixed-rate period", () => {
    const result = ok({ ...base, fixedYears: 10 });
    expect(result.balanceAfterFixed).toBeCloseTo(157_567.9184, 2);
    expect(result.interestDuringFixed).toBeCloseTo(72_147.5893, 2);
  });

  it("caps the fixed-rate period at payoff", () => {
    const result = ok({ ...base, termYears: 5, fixedYears: 10 });
    expect(result.balanceAfterFixed).toBe(0);
    expect(result.interestDuringFixed).toBeCloseTo(result.totalInterest, 6);
  });

  it("leaves the fixed-rate figures empty without a period", () => {
    const result = ok(base);
    expect(result.balanceAfterFixed).toBeNull();
    expect(result.interestDuringFixed).toBeNull();
  });

  it("works at 0 % with no interest at all", () => {
    const result = ok({ ...base, ratePct: 0, termYears: 10 });
    expect(result.monthlyPayment).toBeCloseTo(200_000 / 120, 9);
    expect(result.totalInterest).toBe(0);
    expect(result.months).toBe(120);
  });

  it("accepts a term in part years", () => {
    const result = ok({ ...base, termYears: 2.5 });
    expect(result.months).toBe(30);
    expect(result.rows).toHaveLength(3);
  });
});

describe("computeLoan — payment mode", () => {
  it("solves the term from the payment; the last payment is smaller", () => {
    const result = ok({
      ...base,
      mode: "payment",
      termYears: null,
      monthlyPayment: 1500,
    });
    expect(result.months).toBe(177);
    expect(result.monthlyPayment).toBe(1500);
    expect(result.totalPaid).toBeLessThan(1500 * 177);
    expect(result.totalPaid).toBeGreaterThan(1500 * 176);
    expect(result.rows.at(-1)?.balance).toBe(0);
  });

  it("says the payment is too low when it never repays", () => {
    const result = computeLoan({
      ...base,
      mode: "payment",
      monthlyPayment: 600,
    });
    expect(result).toEqual({ kind: "incomplete", issues: ["payment_too_low"] });
  });

  it("rejects a payment that needs more than the longest term", () => {
    // Interest is 666.67 a month: 667 repays far beyond 50 years.
    const result = computeLoan({
      ...base,
      mode: "payment",
      monthlyPayment: 667,
    });
    expect(result).toEqual({
      kind: "incomplete",
      issues: ["term_out_of_range"],
    });
  });
});

describe("computeLoan — validation", () => {
  it("lists every missing field and sets no defaults", () => {
    const result = computeLoan({
      principal: null,
      ratePct: null,
      mode: "term",
      termYears: null,
      monthlyPayment: null,
      fixedYears: null,
    });
    expect(result).toEqual({
      kind: "incomplete",
      issues: ["principal_missing", "rate_missing", "term_missing"],
    });
  });

  it("asks for a payment in payment mode, not a term", () => {
    const result = computeLoan({ ...base, mode: "payment", termYears: null });
    expect(result).toEqual({ kind: "incomplete", issues: ["payment_missing"] });
  });

  it.each([
    [{ ratePct: -1 }, "rate_out_of_range"],
    [{ ratePct: 31 }, "rate_out_of_range"],
    [{ termYears: 0 }, "term_out_of_range"],
    [{ termYears: LOAN_MAX_YEARS + 1 }, "term_out_of_range"],
    [{ fixedYears: 0 }, "fixed_years_out_of_range"],
    // Under half a month rounds to 0 months: no fixed period to show.
    [{ fixedYears: 0.04 }, "fixed_years_out_of_range"],
    [{ principal: -5 }, "principal_missing"],
    [{ principal: Number.NaN }, "principal_missing"],
  ] as const)("rejects %o", (patch, issue) => {
    const result = computeLoan({ ...base, ...patch });
    expect(result.kind).toBe("incomplete");
    if (result.kind === "incomplete") expect(result.issues).toContain(issue);
  });

  it("rejects a term so short it rounds to no month", () => {
    const result = computeLoan({ ...base, termYears: 0.01 });
    expect(result).toEqual({
      kind: "incomplete",
      issues: ["term_out_of_range"],
    });
  });
});
