import {
  isLoanEligibleOther,
  parseOptionalNonNegativeAmount,
} from "@/lib/captain/accounts/illiquid-shared";
import { portfolioCurrenciesDiffer } from "@/lib/captain/fx/fx-shared";

/**
 * Konten Wert for a loan. Signed, and never the Istwerte net.
 * Unknown when no Restschuld, statement closing, or holdings snapshot exists.
 */
export type LoanListBalance = { known: false } | { known: true; value: number };

export type LoanListBalanceInput = {
  accountType: string | null | undefined;
  remoteKind?: string | null;
  hasBankLink?: boolean;
  statementClosingBalance?: number | string | null;
  holdingsValue?: number | null;
  positionCount?: number | null;
  remainingPrincipal?: number | string | null;
};

function finiteAmount(raw: number | string | null | undefined): number | null {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return null;
  return n;
}

/** Absolute bank saldo as Restschuld, rounded to cents. Non-finite stays unset. */
export function loanRestschuldFromBankSaldo(saldo: number): number | null {
  if (!Number.isFinite(saldo)) return null;
  return Math.round(Math.abs(saldo) * 100) / 100;
}

/** Paid off is 0, not -0, so list and card totals stay a plain zero. */
function signedOutstanding(amount: number): number {
  if (amount === 0) return 0;
  return -Math.abs(amount);
}

/**
 * Null when the row is not a loan (membership, cash, depot, …).
 * AIS: statement closing, then a holdings snapshot. Manual: typed Restschuld.
 * 0 is paid off. Missing inputs stay unknown — never a fabricated minus.
 */
export function loanListBalance(
  input: LoanListBalanceInput,
): LoanListBalance | null {
  if (
    !isLoanEligibleOther({
      accountType: input.accountType,
      remoteKind: input.remoteKind,
    })
  ) {
    return null;
  }
  const kind = input.remoteKind?.trim().toLowerCase() ?? "";
  const ais = Boolean(input.hasBankLink) || kind === "loan";
  if (ais) {
    const closing = finiteAmount(input.statementClosingBalance);
    if (closing != null) {
      return { known: true, value: signedOutstanding(closing) };
    }
    const holdings = finiteAmount(input.holdingsValue);
    const positionCount = input.positionCount ?? 0;
    const hasSnapshot =
      positionCount > 0 || (holdings != null && holdings !== 0);
    if (!hasSnapshot) return { known: false };
    return { known: true, value: signedOutstanding(holdings ?? 0) };
  }
  const typed = parseOptionalNonNegativeAmount(input.remainingPrincipal);
  if (typed == null) return { known: false };
  return { known: true, value: signedOutstanding(typed) };
}

type LoanListValueRow = {
  accountType: string;
  aisRemoteKind?: string | null;
  hasBankLink?: boolean;
  positionCount: number;
  cashValue: number;
  btcValue: number;
  equitiesValue: number;
  remainingPrincipal?: number | string | null;
  remainingPrincipalBase?: number | null;
  nativeCurrency?: string | null;
  totalValue: number;
  loanBalanceKnown?: boolean;
  /** Set when a native balance exists but no portfolio-base rate was found. */
  loanFxMissing?: boolean;
};

/**
 * Closing passed into `withLoanListValue`, in portfolio base.
 * A query-converted closing wins. Otherwise use the statement only when
 * the account currency is already the portfolio currency — a native franc
 * closing must not replace a converted euro Wert.
 */
export function loanListStatementClosing(input: {
  loanClosingBase?: number | null;
  statementClosing?: number | null;
  nativeCurrency?: string | null;
  baseCurrency?: string | null;
}): number | undefined {
  if (
    typeof input.loanClosingBase === "number" &&
    Number.isFinite(input.loanClosingBase)
  ) {
    return input.loanClosingBase;
  }
  const closing = input.statementClosing;
  if (typeof closing !== "number" || !Number.isFinite(closing))
    return undefined;
  const native = input.nativeCurrency?.trim().toUpperCase() ?? "";
  const base = input.baseCurrency?.trim().toUpperCase() ?? "";
  if (native && base && native !== base) return undefined;
  return closing;
}

function holdingsSleeve(row: LoanListValueRow): number {
  const parts = [row.cashValue, row.btcValue, row.equitiesValue];
  return parts.reduce((sum, part) => {
    const n = Number(part);
    return Number.isFinite(n) ? sum + n : sum;
  }, 0);
}

/**
 * Signed Restschuld on `totalValue` when known, else 0 plus `loanBalanceKnown`.
 * Holdings come from the cash / BTC / equity sleeves, not from `totalValue`
 * (that field may already be a display value). Idempotent for the same inputs.
 * Omit `statementClosing` when the caller has no statement; a second call that
 * passes one upgrades an AIS loan from the snapshot or from unknown.
 */
export function withLoanListValue<T extends LoanListValueRow>(
  row: T,
  statementClosing?: number | string | null,
  options?: { baseCurrency?: string | null },
): T & { loanBalanceKnown?: boolean } {
  const foreign = portfolioCurrenciesDiffer(
    row.nativeCurrency,
    options?.baseCurrency,
  );
  const typedBase = finiteAmount(row.remainingPrincipalBase);
  const typedNative = parseOptionalNonNegativeAmount(row.remainingPrincipal);
  // 0 is 0 in every currency. A positive native figure with no rate is not.
  const manualFxMissing =
    foreign && typedBase == null && typedNative != null && typedNative !== 0;
  const balance = loanListBalance({
    accountType: row.accountType,
    remoteKind: row.aisRemoteKind,
    hasBankLink: row.hasBankLink,
    statementClosingBalance: statementClosing,
    holdingsValue: holdingsSleeve(row),
    positionCount: row.positionCount,
    remainingPrincipal: manualFxMissing
      ? null
      : (row.remainingPrincipalBase ?? row.remainingPrincipal),
  });
  if (!balance) return row;
  const fxMissing = Boolean(row.loanFxMissing) || manualFxMissing;
  return {
    ...row,
    totalValue: balance.known ? balance.value : 0,
    loanBalanceKnown: balance.known,
    ...(fxMissing ? { loanFxMissing: true } : {}),
  };
}
