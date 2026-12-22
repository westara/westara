import { describe, expect, it } from "vitest";

import {
  type BridgeLoanRepaidRow,
  bridgeLoanPrincipalHref,
  bridgeLoanPrincipalMissing,
  bridgeLoanRepaid,
  splitPctTemplate,
} from "./bridge-loan-repaid-shared";

function loan(
  overrides: Partial<BridgeLoanRepaidRow> = {},
): BridgeLoanRepaidRow {
  return {
    accountType: "loan",
    isActive: true,
    loanBalanceKnown: true,
    totalValue: -152_000,
    originalPrincipalBase: 400_000,
    ...overrides,
  };
}

describe("bridgeLoanRepaid", () => {
  it("repaid share = 1 − Restschuld / Darlehensbetrag", () => {
    const repaid = bridgeLoanRepaid([loan()]);
    expect(repaid).toEqual({
      repaidPct: 62,
      remaining: 152_000,
      original: 400_000,
      loanCount: 1,
      propertyEquity: null,
    });
  });

  it("sums several loans before taking the share", () => {
    const repaid = bridgeLoanRepaid([
      loan(),
      loan({ totalValue: -8_000, originalPrincipalBase: 20_000 }),
    ]);
    expect(repaid?.remaining).toBe(160_000);
    expect(repaid?.original).toBe(420_000);
    expect(repaid?.repaidPct).toBeCloseTo((1 - 160 / 420) * 100, 6);
    expect(repaid?.loanCount).toBe(2);
  });

  it("no loan, or no Darlehensbetrag: no card (never sample numbers)", () => {
    expect(bridgeLoanRepaid([])).toBeNull();
    expect(
      bridgeLoanRepaid([loan({ originalPrincipalBase: null })]),
    ).toBeNull();
    expect(bridgeLoanRepaid([loan({ originalPrincipalBase: 0 })])).toBeNull();
  });

  it("skips unknown Restschuld, inactive loans and other account types", () => {
    expect(
      bridgeLoanRepaid([
        loan({ loanBalanceKnown: false }),
        loan({ isActive: false }),
        loan({ accountType: "bank_cash" }),
        loan({ totalValue: Number.NaN }),
      ]),
    ).toBeNull();
  });

  it("a paid-off loan is 100 % repaid", () => {
    expect(bridgeLoanRepaid([loan({ totalValue: 0 })])?.repaidPct).toBe(100);
  });

  it("Restschuld above the Darlehensbetrag clamps to 0 %", () => {
    expect(bridgeLoanRepaid([loan({ totalValue: -410_000 })])?.repaidPct).toBe(
      0,
    );
  });

  it("reads an unsigned Restschuld the same", () => {
    expect(bridgeLoanRepaid([loan({ totalValue: 152_000 })])?.repaidPct).toBe(
      62,
    );
  });
});

describe("bridgeLoanRepaid propertyEquity", () => {
  const home = (
    overrides: Partial<BridgeLoanRepaidRow> = {},
  ): BridgeLoanRepaidRow => ({
    accountType: "home",
    isActive: true,
    totalValue: 0,
    linkedLoanAccountId: "loan-1",
    yourValueBase: 452_490,
    ...overrides,
  });

  it("property value minus the Restschuld of its loan", () => {
    const repaid = bridgeLoanRepaid([
      loan({ id: "loan-1", totalValue: -214_600 }),
      home(),
    ]);
    expect(repaid?.propertyEquity).toEqual({
      value: 452_490 - 214_600,
      propertyCount: 1,
    });
  });

  it("only real estate tied to a counted loan, with a value", () => {
    expect(
      bridgeLoanRepaid([
        loan({ id: "loan-1" }),
        home({ accountType: "vehicle" }),
        home({ linkedLoanAccountId: "other" }),
        home({ linkedLoanAccountId: null }),
        home({ yourValueBase: null }),
        home({ isActive: false }),
      ])?.propertyEquity,
    ).toBeNull();
    // A loan without Darlehensbetrag is not counted, so its home is not either.
    expect(
      bridgeLoanRepaid([
        loan({ id: "loan-1" }),
        loan({ id: "loan-2", originalPrincipalBase: null }),
        home({ linkedLoanAccountId: "loan-2" }),
      ])?.propertyEquity,
    ).toBeNull();
  });

  it("sums two financed homes; an underwater home goes negative", () => {
    const repaid = bridgeLoanRepaid([
      loan({ id: "loan-1", totalValue: -100_000 }),
      loan({ id: "loan-2", totalValue: -300_000 }),
      home({ linkedLoanAccountId: "loan-1", yourValueBase: 250_000 }),
      home({
        accountType: "property",
        linkedLoanAccountId: "loan-2",
        yourValueBase: 280_000,
      }),
    ]);
    expect(repaid?.propertyEquity).toEqual({
      value: 530_000 - 400_000,
      propertyCount: 2,
    });
    expect(
      bridgeLoanRepaid([
        loan({ id: "loan-1", totalValue: -300_000 }),
        home({ yourValueBase: 250_000 }),
      ])?.propertyEquity?.value,
    ).toBe(-50_000);
  });
});

describe("splitPctTemplate", () => {
  it("keeps the words where the locale puts them", () => {
    expect(splitPctTemplate("{pct} getilgt")).toEqual({
      before: "",
      after: " getilgt",
    });
    expect(splitPctTemplate("rimborsato {pct}")).toEqual({
      before: "rimborsato ",
      after: "",
    });
  });

  it("a template without the figure trails its words", () => {
    expect(splitPctTemplate("getilgt")).toEqual({
      before: "",
      after: " getilgt",
    });
  });
});

describe("bridgeLoanPrincipalMissing (2026-12-22)", () => {
  it("asks for the Darlehensbetrag of an active loan with a Restschuld", () => {
    expect(
      bridgeLoanPrincipalMissing([
        loan({ id: "a", originalPrincipal: null, originalPrincipalBase: null }),
        loan({ id: "b", originalPrincipal: null, originalPrincipalBase: null }),
      ]),
    ).toEqual({ accountId: "a", count: 2 });
  });

  it("does not ask when the amount is typed, even without an FX rate", () => {
    expect(
      bridgeLoanPrincipalMissing([
        loan({ id: "a", originalPrincipal: 300_000 }),
        loan({
          id: "b",
          originalPrincipal: 250_000,
          originalPrincipalBase: null,
        }),
      ]),
    ).toBeNull();
  });

  it("leaves closed loans, unknown balances and other accounts alone", () => {
    expect(
      bridgeLoanPrincipalMissing([
        loan({ id: "a", isActive: false, originalPrincipal: null }),
        loan({ id: "b", loanBalanceKnown: false, originalPrincipal: null }),
        loan({ id: "c", accountType: "home", originalPrincipal: null }),
        loan({ originalPrincipal: null }),
      ]),
    ).toBeNull();
  });

  it("opens that loan on Konten, loans only", () => {
    expect(bridgeLoanPrincipalHref("acc-1")).toBe(
      "/accounts?slice=loan&account=acc-1",
    );
  });
});
