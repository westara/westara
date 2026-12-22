import { describe, expect, it } from "vitest";

import {
  computeInvestment,
  type InvestmentInputs,
  investmentSensitivity,
  investmentSensitivityGrowths,
  investmentWacc,
  irr,
  npv,
  paybackYears,
} from "@/lib/captain/calculators/investment-shared";

/**
 * The old Partner Portal defaults, every field: 25,000, 50 % on a loan at
 * 7 % (term = the five cash-flow years), 1 % bank fee, cost of equity 10 %,
 * tax 30 %, inflation 2 %, cash flows 6,000 × 5, sensitivity 0 %–5 % in five
 * steps, discounted at the WACC. Expected values come from running the
 * portal's own script on these inputs.
 */
const portal: InvestmentInputs = {
  investment: 25_000,
  loanSharePct: 50,
  loanRatePct: 7,
  loanTermYears: 5,
  bankFeePct: 1,
  annualInflow: null,
  inflowsByYear: [6000, 6000, 6000, 6000, 6000],
  years: 5,
  growthPct: 2,
  residualValue: null,
  costOfEquityPct: 10,
  taxRatePct: 30,
  discountBasis: "wacc",
  sensitivityFromPct: 0,
  sensitivityToPct: 5,
  sensitivitySteps: 5,
};

/** The same investment typed as one steady amount, without a range. */
const steady: InvestmentInputs = {
  ...portal,
  annualInflow: 6000,
  inflowsByYear: null,
  sensitivityFromPct: null,
  sensitivityToPct: null,
  sensitivitySteps: null,
};

const PORTAL_FLOWS = [
  -12625, 3029.82021894758, 3149.82021894758, 3272.2202189475797,
  3397.0682189475806, 3524.41317894758,
];

function ok(inputs: InvestmentInputs) {
  const result = computeInvestment(inputs);
  if (result.kind !== "ok") {
    throw new Error(`expected ok, got ${result.issues.join(", ")}`);
  }
  return result;
}

describe("npv / irr / payback", () => {
  it("discounts year 0 not at all and year t by (1+r)^t", () => {
    expect(npv(0.1, [-100, 110])).toBeCloseTo(0, 12);
    expect(npv(0, [-100, 30, 30])).toBe(-40);
  });

  it("finds the IRR of a plain bond", () => {
    expect(irr([-100, 10, 110])).toBeCloseTo(0.1, 9);
  });

  it("matches the portal IRR on its own flows", () => {
    expect(irr(PORTAL_FLOWS)).toBeCloseTo(0.09088399222915322, 9);
  });

  it("has no IRR when the flows never change sign (portal threw)", () => {
    expect(irr([-10_000, -1000, -1000])).toBeNull();
    expect(irr([100, 100])).toBeNull();
    expect(irr([0, 0, 0])).toBeNull();
  });

  it("falls back when Newton does not settle", () => {
    // A deep loss: the root is near −90 %, far from Newton's 10 % start.
    const rate = irr([-1000, 50, 50]);
    expect(rate).not.toBeNull();
    expect(npv(rate as number, [-1000, 50, 50])).toBeCloseTo(0, 6);
  });

  it("interpolates payback inside the year it turns positive", () => {
    expect(paybackYears([-100, 40, 40, 40])).toBeCloseTo(2.5, 12);
    expect(paybackYears([-100, 100])).toBe(1);
    expect(paybackYears([0, 10])).toBe(0);
    expect(paybackYears([-100, 10, 10])).toBeNull();
  });
});

describe("computeInvestment — parity with the Partner Portal", () => {
  it("reproduces debt, equity, fee, EMI and cash flows", () => {
    const result = ok(portal);
    expect(result.loanAmount).toBe(12_500);
    expect(result.equity).toBe(12_500);
    expect(result.bankFee).toBe(125);
    expect(result.monthlyPayment).toBeCloseTo(247.51498175436834, 9);
    expect(result.rows.map((row) => row.net)).toEqual(
      PORTAL_FLOWS.map((flow) => expect.closeTo(flow, 6)),
    );
  });

  it("reproduces the WACC from cost of equity and tax", () => {
    expect(ok(portal).wacc).toBeCloseTo(0.0745, 12);
  });

  it("reproduces NPV (at the WACC) and IRR", () => {
    const result = ok(portal);
    expect(result.discountRate).toBeCloseTo(0.0745, 12);
    expect(result.npv).toBeCloseTo(569.7574797709581, 6);
    expect(result.irr).toBeCloseTo(0.09088399222915322, 9);
  });

  it("reproduces the portal's inflation table (0 % to 5 %, five steps)", () => {
    const rows = ok(portal).sensitivity;
    expect(rows.map((row) => row.growthPct)).toEqual([0, 1.25, 2.5, 3.75, 5]);
    expect(rows.map((row) => row.npv.toFixed(2))).toEqual([
      "-350.40",
      "220.56",
      "805.35",
      "1404.23",
      "2017.46",
    ]);
    expect(rows.map((row) => ((row.irr ?? 0) * 100).toFixed(2))).toEqual([
      "6.40",
      "8.09",
      "9.74",
      "11.35",
      "12.92",
    ]);
  });

  it("gives the same result for a steady amount as for the same list", () => {
    const list = ok(portal);
    const flat = ok(steady);
    expect(flat.npv).toBeCloseTo(list.npv, 9);
    expect(flat.irr).toBeCloseTo(list.irr as number, 12);
  });
});

describe("computeInvestment — per-year inflows", () => {
  it("uses each year's amount, grown from year 2", () => {
    const result = ok({
      ...portal,
      loanSharePct: 0,
      inflowsByYear: [1000, 2000, 3000, 4000, 5000],
      growthPct: 10,
    });
    expect(result.rows.slice(1).map((row) => row.inflow)).toEqual([
      expect.closeTo(1000, 9),
      expect.closeTo(2200, 9),
      expect.closeTo(3630, 9),
      expect.closeTo(5324, 9),
      expect.closeTo(7320.5, 9),
    ]);
  });

  it("allows a negative year (the portal took any number)", () => {
    const result = ok({
      ...portal,
      inflowsByYear: [-2000, 6000, 6000, 6000, 6000],
    });
    expect(result.rows[1]?.inflow).toBe(-2000);
  });

  it("ignores list entries beyond the years", () => {
    const result = ok({
      ...portal,
      inflowsByYear: [6000, 6000, 6000, 6000, 6000, null, 9999],
    });
    expect(result.rows).toHaveLength(6);
  });

  it("asks for every year in the list", () => {
    for (const inflowsByYear of [
      [6000, 6000, null, 6000, 6000],
      [6000, 6000],
    ]) {
      const result = computeInvestment({ ...portal, inflowsByYear });
      expect(result).toEqual({
        kind: "incomplete",
        issues: ["inflow_missing"],
      });
    }
  });

  it("does not need the steady amount when a list is given", () => {
    expect(ok({ ...portal, annualInflow: null }).rows).toHaveLength(6);
  });
});

describe("computeInvestment — discount basis and WACC", () => {
  it("discounts at the cost of equity when chosen", () => {
    const result = ok({ ...portal, discountBasis: "equity" });
    expect(result.discountRate).toBeCloseTo(0.1, 12);
    expect(result.npv).toBeCloseTo(npv(0.1, PORTAL_FLOWS), 9);
    expect(result.wacc).toBeCloseTo(0.0745, 12);
  });

  it("is the cost of equity without a loan", () => {
    expect(investmentWacc({ ...portal, loanSharePct: null })).toBeCloseTo(
      0.1,
      12,
    );
  });

  it("treats an empty tax rate as no tax shield", () => {
    // 0.5 × 10 % + 0.5 × 7 % = 8.5 %
    expect(investmentWacc({ ...portal, taxRatePct: null })).toBeCloseTo(
      0.085,
      12,
    );
  });

  it("leaves IRR and payback the same whatever the basis", () => {
    const wacc = ok(portal);
    const equity = ok({ ...portal, discountBasis: "equity" });
    expect(equity.irr).toBeCloseTo(wacc.irr as number, 12);
    expect(equity.paybackYears).toBeCloseTo(wacc.paybackYears as number, 12);
  });
});

describe("computeInvestment — fixes over the portal", () => {
  it("works with a 0 % loan (the portal turned every figure into NaN)", () => {
    const result = ok({ ...portal, loanRatePct: 0 });
    expect(result.monthlyPayment).toBeCloseTo(12_500 / 60, 9);
    expect(result.totalInterest).toBe(0);
    expect(Number.isFinite(result.npv)).toBe(true);
    expect(result.irr).not.toBeNull();
  });

  it("stops loan payments when a shorter loan is paid off", () => {
    const result = ok({ ...portal, loanTermYears: 2 });
    const service = result.rows.map((row) => row.debtService);
    expect(service[1]).toBeGreaterThan(0);
    expect(service[2]).toBeGreaterThan(0);
    expect(service.slice(3)).toEqual([0, 0, 0]);
  });

  it("repays a longer loan's open balance in the last year", () => {
    const short = ok(portal);
    const long = ok({ ...portal, loanTermYears: 20 });
    const rates = long.rows.slice(1, -1).map((row) => row.debtService);
    for (const paid of rates) {
      expect(paid).toBeCloseTo(long.monthlyPayment * 12, 6);
    }
    const last = long.rows.at(-1);
    expect(last?.debtService).toBeGreaterThan(long.monthlyPayment * 12);
    expect(long.totalInterest).toBeGreaterThan(short.totalInterest);
  });

  it("adds a sale value to the last year's inflow", () => {
    const result = ok({ ...portal, residualValue: 10_000 });
    const base = ok(portal);
    expect(result.rows.at(-1)?.inflow).toBeCloseTo(
      (base.rows.at(-1)?.inflow ?? 0) + 10_000,
      6,
    );
    expect(result.npv).toBeGreaterThan(base.npv);
  });
});

describe("computeInvestment — without a loan", () => {
  it("puts the whole price in year 0 and pays no fee", () => {
    const result = ok({
      ...steady,
      loanSharePct: null,
      loanRatePct: null,
      loanTermYears: null,
      bankFeePct: 1,
    });
    expect(result.loanAmount).toBe(0);
    expect(result.bankFee).toBe(0);
    expect(result.monthlyPayment).toBe(0);
    expect(result.rows[0]?.net).toBe(-25_000);
    expect(result.rows.slice(1).every((row) => row.debtService === 0)).toBe(
      true,
    );
  });

  it("keeps a running total that ends at the undiscounted sum", () => {
    const result = ok({ ...steady, loanSharePct: 0 });
    const sum = result.rows.reduce((total, row) => total + row.net, 0);
    expect(result.totalNet).toBeCloseTo(sum, 9);
    expect(result.rows.at(-1)?.cumulative).toBeCloseTo(sum, 9);
  });

  it("flat growth when growth is empty", () => {
    const result = ok({ ...steady, growthPct: null, loanSharePct: 0 });
    expect(result.rows.slice(1).map((row) => row.inflow)).toEqual([
      6000, 6000, 6000, 6000, 6000,
    ]);
  });
});

describe("computeInvestment — sensitivity rows", () => {
  it("shows the typed growth ±1 and ±2 points without a range", () => {
    const result = ok(steady);
    expect(result.sensitivity.map((row) => row.growthPct)).toEqual([
      0, 1, 2, 3, 4,
    ]);
    expect(result.sensitivity[2]?.npv).toBeCloseTo(result.npv, 9);
  });

  it("drops default steps outside the accepted growth range", () => {
    expect(investmentSensitivityGrowths({ ...steady, growthPct: 19 })).toEqual([
      17, 18, 19, 20,
    ]);
  });

  it("spreads a typed range evenly over the steps", () => {
    expect(
      investmentSensitivityGrowths({
        ...steady,
        sensitivityFromPct: -1,
        sensitivityToPct: 3,
        sensitivitySteps: 3,
      }),
    ).toEqual([-1, 1, 3]);
  });

  it.each([
    [{ sensitivityFromPct: 0 }, "sensitivity_incomplete"],
    [{ sensitivityFromPct: 0, sensitivityToPct: 5 }, "sensitivity_incomplete"],
    [
      { sensitivityFromPct: 5, sensitivityToPct: 0, sensitivitySteps: 3 },
      "sensitivity_out_of_range",
    ],
    [
      // Equal ends would repeat one growth rate (and one row key) per step.
      { sensitivityFromPct: 2, sensitivityToPct: 2, sensitivitySteps: 3 },
      "sensitivity_out_of_range",
    ],
    [
      { sensitivityFromPct: 0, sensitivityToPct: 5, sensitivitySteps: 1 },
      "sensitivity_out_of_range",
    ],
    [
      { sensitivityFromPct: 0, sensitivityToPct: 5, sensitivitySteps: 12 },
      "sensitivity_out_of_range",
    ],
    [
      { sensitivityFromPct: 0, sensitivityToPct: 5, sensitivitySteps: 2.5 },
      "sensitivity_out_of_range",
    ],
    [
      { sensitivityFromPct: -30, sensitivityToPct: 5, sensitivitySteps: 3 },
      "sensitivity_out_of_range",
    ],
  ] as const)("rejects the range %o", (patch, issue) => {
    const result = computeInvestment({ ...steady, ...patch });
    expect(result).toEqual({ kind: "incomplete", issues: [issue] });
  });
});

describe("computeInvestment — validation", () => {
  it("lists every missing field and sets no defaults", () => {
    const result = computeInvestment({
      investment: null,
      loanSharePct: null,
      loanRatePct: null,
      loanTermYears: null,
      bankFeePct: null,
      annualInflow: null,
      inflowsByYear: null,
      years: null,
      growthPct: null,
      residualValue: null,
      costOfEquityPct: null,
      taxRatePct: null,
      discountBasis: "equity",
      sensitivityFromPct: null,
      sensitivityToPct: null,
      sensitivitySteps: null,
    });
    expect(result).toEqual({
      kind: "incomplete",
      issues: [
        "investment_missing",
        "inflow_missing",
        "years_missing",
        "cost_of_equity_missing",
      ],
    });
  });

  it("asks for loan rate and term only when there is a loan", () => {
    const result = computeInvestment({
      ...portal,
      loanRatePct: null,
      loanTermYears: null,
    });
    expect(result).toEqual({
      kind: "incomplete",
      issues: ["loan_rate_missing", "loan_term_missing"],
    });
  });

  it.each([
    [{ loanSharePct: 101 }, "loan_share_out_of_range"],
    [{ loanSharePct: -1 }, "loan_share_out_of_range"],
    [{ loanRatePct: 31 }, "loan_rate_out_of_range"],
    [{ loanTermYears: 0 }, "loan_term_out_of_range"],
    [{ bankFeePct: 11 }, "bank_fee_out_of_range"],
    [{ growthPct: -21 }, "growth_out_of_range"],
    [{ residualValue: -1 }, "residual_out_of_range"],
    [{ costOfEquityPct: 51 }, "cost_of_equity_out_of_range"],
    [{ taxRatePct: 101 }, "tax_rate_out_of_range"],
    [{ taxRatePct: -1 }, "tax_rate_out_of_range"],
    [{ years: 0 }, "years_out_of_range"],
    [{ years: 51 }, "years_out_of_range"],
    [{ investment: 0 }, "investment_missing"],
  ] as const)("rejects %o", (patch, issue) => {
    const result = computeInvestment({ ...steady, ...patch });
    expect(result.kind).toBe("incomplete");
    if (result.kind === "incomplete") expect(result.issues).toContain(issue);
  });

  it("returns no sensitivity rows for incomplete inputs", () => {
    expect(investmentSensitivity({ ...steady, years: null }, [0, 1])).toEqual(
      [],
    );
  });
});
