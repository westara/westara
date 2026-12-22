import { describe, expect, it } from "vitest";

import {
  loanListBalance,
  loanListStatementClosing,
  loanRestschuldFromBankSaldo,
  withLoanListValue,
} from "@/lib/captain/accounts/loan-list-shared";

function loanRow(
  overrides: Partial<{
    accountType: string;
    aisRemoteKind: string | null;
    hasBankLink: boolean;
    positionCount: number;
    cashValue: number;
    btcValue: number;
    equitiesValue: number;
    remainingPrincipal: number | string | null;
    remainingPrincipalBase: number | null;
    nativeCurrency: string | null;
    totalValue: number;
    loanFxMissing: boolean;
    loanBalanceKnown: boolean;
  }> = {},
) {
  return {
    accountType: "loan",
    aisRemoteKind: null as string | null,
    hasBankLink: false,
    positionCount: 0,
    cashValue: 0,
    btcValue: 0,
    equitiesValue: 0,
    remainingPrincipal: null as number | string | null,
    totalValue: 0,
    ...overrides,
  };
}

describe("loanRestschuldFromBankSaldo", () => {
  it("stores the absolute saldo in cents", () => {
    expect(loanRestschuldFromBankSaldo(-1250.126)).toBe(1250.13);
    expect(loanRestschuldFromBankSaldo(0)).toBe(0);
    expect(loanRestschuldFromBankSaldo(Number.NaN)).toBeNull();
  });
});

describe("loanListBalance", () => {
  it("signs a typed Restschuld, including paid off", () => {
    expect(
      loanListBalance({ accountType: "loan", remainingPrincipal: 100_000 }),
    ).toEqual({ known: true, value: -100_000 });
    expect(
      loanListBalance({ accountType: "loan", remainingPrincipal: 0 }),
    ).toEqual({ known: true, value: 0 });
    expect(
      loanListBalance({ accountType: "loan", remainingPrincipal: "2500.50" }),
    ).toEqual({ known: true, value: -2500.5 });
  });

  it("stays unknown when a manual loan has no Restschuld", () => {
    expect(
      loanListBalance({ accountType: "loan", remainingPrincipal: null }),
    ).toEqual({ known: false });
    expect(loanListBalance({ accountType: "other" })).toEqual({
      known: false,
    });
  });

  it("uses the AIS closing, including a zero paid-off statement", () => {
    expect(
      loanListBalance({
        accountType: "loan",
        remoteKind: "loan",
        statementClosingBalance: 12_000,
        remainingPrincipal: 1,
      }),
    ).toEqual({ known: true, value: -12_000 });
    expect(
      loanListBalance({
        accountType: "loan",
        hasBankLink: true,
        statementClosingBalance: -12_000,
      }),
    ).toEqual({ known: true, value: -12_000 });
    expect(
      loanListBalance({
        accountType: "loan",
        remoteKind: "loan",
        statementClosingBalance: 0,
      }),
    ).toEqual({ known: true, value: 0 });
  });

  it("falls back to a holdings snapshot, never typed principal or Istwerte", () => {
    expect(
      loanListBalance({
        accountType: "loan",
        remoteKind: "loan",
        holdingsValue: 8_000,
        positionCount: 0,
        remainingPrincipal: 99,
      }),
    ).toEqual({ known: true, value: -8_000 });
    expect(
      loanListBalance({
        accountType: "other",
        remoteKind: "loan",
        holdingsValue: -8_000,
        positionCount: 1,
      }),
    ).toEqual({ known: true, value: -8_000 });
    expect(
      loanListBalance({
        accountType: "loan",
        remoteKind: "loan",
        holdingsValue: 0,
        positionCount: 0,
        remainingPrincipal: 99,
      }),
    ).toEqual({ known: false });
  });

  it("is not a loan for membership, or for a leftover membership remote", () => {
    expect(loanListBalance({ accountType: "membership" })).toBeNull();
    expect(
      loanListBalance({
        accountType: "membership",
        remoteKind: "loan",
        remainingPrincipal: 10,
      }),
    ).toBeNull();
    expect(
      loanListBalance({
        accountType: "other",
        remoteKind: "membership",
        remainingPrincipal: 10,
      }),
    ).toBeNull();
    expect(
      loanListBalance({ accountType: "bank_cash", remainingPrincipal: 10 }),
    ).toBeNull();
  });
});

describe("loanListStatementClosing", () => {
  it("keeps the converted closing ahead of the native statement", () => {
    expect(
      loanListStatementClosing({
        loanClosingBase: 10_800,
        statementClosing: 12_000,
        nativeCurrency: "CHF",
        baseCurrency: "EUR",
      }),
    ).toBe(10_800);
  });

  it("keeps a paid-off converted closing of zero", () => {
    expect(
      loanListStatementClosing({
        loanClosingBase: 0,
        statementClosing: 12_000,
        nativeCurrency: "CHF",
        baseCurrency: "EUR",
      }),
    ).toBe(0);
  });

  it("uses the statement when the account currency is the portfolio currency", () => {
    expect(
      loanListStatementClosing({
        statementClosing: 12_000,
        nativeCurrency: "EUR",
        baseCurrency: "eur",
      }),
    ).toBe(12_000);
  });

  it("drops a native closing that is not in the portfolio currency", () => {
    expect(
      loanListStatementClosing({
        statementClosing: 12_000,
        nativeCurrency: "CHF",
        baseCurrency: "EUR",
      }),
    ).toBeUndefined();
  });
});

describe("withLoanListValue", () => {
  it("signs from sleeves and principal, not from a prefilled total", () => {
    const once = withLoanListValue(
      loanRow({
        remainingPrincipal: 100_000,
        cashValue: 40,
        totalValue: 600,
      }),
    );
    expect(once.totalValue).toBe(-100_000);
    expect(once.loanBalanceKnown).toBe(true);
    const twice = withLoanListValue(once);
    expect(twice.totalValue).toBe(-100_000);
    expect(twice.loanBalanceKnown).toBe(true);
  });

  it("marks an unknown manual loan as unknown and zero", () => {
    const row = withLoanListValue(loanRow({ totalValue: -1 }));
    expect(row.totalValue).toBe(0);
    expect(row.loanBalanceKnown).toBe(false);
  });

  it("upgrades an AIS loan when a later call passes the statement", () => {
    const unknown = withLoanListValue(
      loanRow({
        aisRemoteKind: "loan",
        remainingPrincipal: 50_000,
        totalValue: -50_000,
      }),
    );
    expect(unknown.loanBalanceKnown).toBe(false);
    const known = withLoanListValue(unknown, 12_000);
    expect(known.totalValue).toBe(-12_000);
    expect(known.loanBalanceKnown).toBe(true);
    expect(withLoanListValue(known, 12_000).totalValue).toBe(-12_000);
  });

  it("prefers the FX principal and leaves membership rows unchanged", () => {
    const fx = withLoanListValue(
      loanRow({
        remainingPrincipal: 100,
        remainingPrincipalBase: 90,
      }),
    );
    expect(fx.totalValue).toBe(-90);
    const share = withLoanListValue(
      loanRow({
        accountType: "membership",
        totalValue: 400,
        cashValue: 400,
      }),
    );
    expect(share.totalValue).toBe(400);
    expect(share.loanBalanceKnown).toBeUndefined();
  });

  it("does not book a JPY or PLN principal as euros when the rate is missing", () => {
    const jpy = withLoanListValue(
      loanRow({
        nativeCurrency: "JPY",
        remainingPrincipal: 10_000_000,
        totalValue: -10_000_000,
      }),
      undefined,
      { baseCurrency: "EUR" },
    );
    expect(jpy.totalValue).toBe(0);
    expect(jpy.loanBalanceKnown).toBe(false);
    expect(jpy.loanFxMissing).toBe(true);

    const pln = withLoanListValue(
      loanRow({
        nativeCurrency: "PLN",
        remainingPrincipal: 400_000,
      }),
      undefined,
      { baseCurrency: "EUR" },
    );
    expect(pln.totalValue).not.toBe(-400_000);
    expect(pln.loanBalanceKnown).toBe(false);
    expect(pln.loanFxMissing).toBe(true);

    const paidOff = withLoanListValue(
      loanRow({ nativeCurrency: "JPY", remainingPrincipal: 0 }),
      undefined,
      { baseCurrency: "EUR" },
    );
    expect(paidOff.totalValue).toBe(0);
    expect(paidOff.loanBalanceKnown).toBe(true);
    expect(paidOff.loanFxMissing).toBeUndefined();
  });
});
