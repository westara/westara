/**
 * Client-safe account statement types + display helpers.
 * "Statement check" — opening + txs = closing (not duplicate reconcile).
 */

import {
  roundStatementMoney,
  STATEMENT_INTEGRITY_TOLERANCE,
  type StatementIntegrityStatus,
} from "@/lib/captain/budget/budget-statement-integrity-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatDateDayLongMonth,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export type AccountStatementSource =
  | "camt"
  | "csv"
  | "csv_manual"
  | "ais"
  | "manual";

export type AccountStatementRow = {
  id: string;
  accountId: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
  currency: string;
  source: AccountStatementSource;
  integrityStatus: StatementIntegrityStatus;
  integrityDelta: number;
  signedTxSum: number | null;
  txCount: number;
  iban: string | null;
  multiStatement: boolean;
  fileLabel: string | null;
  createdAt: string;
  /**
   * What a gap means. `file`: the file does not add up by itself.
   * `balance`: it does, but Westara shows another balance on its last day.
   */
  gapKind?: "file" | "balance";
};

export type AccountStatementCreateInput = {
  accountId?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  openingBalance?: number | null;
  closingBalance?: number | null;
  currency?: string | null;
  source: AccountStatementSource;
  integrityStatus: StatementIntegrityStatus;
  integrityDelta?: number;
  signedTxSum?: number | null;
  txCount?: number;
  iban?: string | null;
  multiStatement?: boolean;
  fileLabel?: string | null;
  accountName?: string | null;
};

/** Payload from bank import client → bulk create API. */
export type BankImportStatementEnvelope = {
  opening: number | null;
  closing: number | null;
  currency?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  iban?: string | null;
  multiStatement?: boolean;
  source: AccountStatementSource;
  integrityStatus: StatementIntegrityStatus;
  integrityDelta: number;
  signedTxSum: number;
  txCount: number;
  fileLabel?: string | null;
  accountName?: string | null;
  accountId?: string | null;
};

export function isAccountStatementSource(
  raw: string | null | undefined,
): raw is AccountStatementSource {
  return (
    raw === "camt" ||
    raw === "csv" ||
    raw === "csv_manual" ||
    raw === "ais" ||
    raw === "manual"
  );
}

export function isStatementIntegrityStatus(
  raw: string | null | undefined,
): raw is StatementIntegrityStatus {
  return raw === "balanced" || raw === "gap" || raw === "unknown";
}

/** Prefer statement FrToDt; fall back to created month. */
export function formatAccountStatementPeriodLabel(
  row: Pick<AccountStatementRow, "periodStart" | "periodEnd" | "createdAt">,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
): string {
  if (row.periodStart && row.periodEnd) {
    if (row.periodStart === row.periodEnd) return row.periodStart;
    // Same calendar month → "Mar 2026"
    const start = row.periodStart.slice(0, 7);
    const end = row.periodEnd.slice(0, 7);
    if (start === end) {
      const [y, m] = start.split("-").map(Number);
      if (y && m) {
        return new Date(y, m - 1, 1).toLocaleString(formatLocale, {
          month: "short",
          year: "numeric",
        });
      }
    }
    return `${row.periodStart} – ${row.periodEnd}`;
  }
  const created = row.createdAt.slice(0, 10);
  const [y, m] = created.split("-").map(Number);
  if (y && m) {
    return new Date(y, m - 1, 1).toLocaleString(formatLocale, {
      month: "short",
      year: "numeric",
    });
  }
  return created;
}

export type StatementCashOpeningSupersededInput = {
  asOfDate?: string | null;
  updatedAt?: string | null;
};

/**
 * True when an account's cash balance was explicitly set at or after the
 * statement's period (and strictly after the statement row was recorded),
 * making an older statement-import gap line stale on /accounts.
 */
export function isStatementGapSupersededByCashSnapshot(
  row: Pick<AccountStatementRow, "periodEnd" | "periodStart" | "createdAt">,
  cashOpening?: StatementCashOpeningSupersededInput | null,
): boolean {
  const asOf = cashOpening?.asOfDate?.trim().slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return false;
  const statementAsOf = (
    row.periodEnd ??
    row.periodStart ??
    row.createdAt
  ).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(statementAsOf)) return false;
  if (asOf < statementAsOf) return false;
  // Fail closed: without two parseable timestamps we cannot tell that the
  // cash balance was saved after the statement, so keep the gap visible.
  const updatedAt = cashOpening?.updatedAt?.trim();
  if (!updatedAt) return false;
  const updatedMs = Date.parse(updatedAt);
  const createdMs = Date.parse(row.createdAt);
  if (!Number.isFinite(updatedMs) || !Number.isFinite(createdMs)) return false;
  return updatedMs > createdMs;
}

/** Balance the account shows on the statement's last day, read after the save. */
export type StatementLiveBalance = {
  /** False: the bank or another source owns the balance now. */
  manualCash: boolean;
  /** Null: the account has bookings but no balance. */
  balance: number | null;
  cashOpening: StatementCashOpeningSupersededInput | null;
};

/** closing − (opening + Σ rows) of the file alone. Null: cannot be told. */
export function statementFileGap(
  row: Pick<
    AccountStatementRow,
    "openingBalance" | "closingBalance" | "signedTxSum"
  >,
): number | null {
  if (
    row.openingBalance == null ||
    row.closingBalance == null ||
    row.signedTxSum == null
  ) {
    return null;
  }
  return roundStatementMoney(
    row.closingBalance - row.openingBalance - row.signedTxSum,
  );
}

/** A statement in EUR (blank counts as EUR, the import default). */
export function isEurStatementCurrency(
  currency: string | null | undefined,
): boolean {
  return (currency?.trim().toUpperCase() || "EUR") === "EUR";
}

/**
 * A stored gap is what the import saw. Read it against the balance of today:
 * a balance set since then, or bookings added since then, may have closed it.
 * Convention as stored: closing − what Westara shows.
 */
export function recheckStatementGap(
  row: AccountStatementRow,
  live: StatementLiveBalance | null,
): AccountStatementRow {
  if (row.integrityStatus !== "gap") return row;
  const closed: AccountStatementRow = {
    ...row,
    integrityStatus: "balanced",
    integrityDelta: 0,
  };
  if (isStatementGapSupersededByCashSnapshot(row, live?.cashOpening)) {
    return closed;
  }
  const fileGap = statementFileGap(row);
  if (fileGap == null || Math.abs(fileGap) > STATEMENT_INTEGRITY_TOLERANCE) {
    return {
      ...row,
      gapKind: "file",
      integrityDelta: fileGap ?? row.integrityDelta,
    };
  }
  if (!row.accountId || !row.periodEnd || row.closingBalance == null) {
    return { ...row, gapKind: "balance" };
  }
  if (!live?.manualCash || live.balance == null) return closed;
  const opening = live.cashOpening?.asOfDate?.slice(0, 10);
  // The shown balance starts after this statement ended.
  if (opening && opening > row.periodEnd) return closed;
  // The shown balance is EUR and the file adds up by itself: another currency
  // cannot be read against it. Unknown, not a gap: no line, no claim, no
  // balance to take. The stored delta is kept as the import saw it.
  if (!isEurStatementCurrency(row.currency)) {
    return { ...row, integrityStatus: "unknown", gapKind: undefined };
  }
  const delta = roundStatementMoney(row.closingBalance - live.balance);
  return Math.abs(delta) <= STATEMENT_INTEGRITY_TOLERANCE
    ? closed
    : { ...row, gapKind: "balance", integrityDelta: delta };
}

export type StatementGapCopy = {
  /** Westara shows more than the bank. */
  more: (delta: string, date: string) => string;
  /** Westara shows less than the bank. */
  less: (delta: string, date: string) => string;
  /** The file does not add up by itself. */
  file: (period: string, delta: string) => string;
};

/**
 * Plain-language gap line for one account (Konten and Einnahmen & Ausgaben).
 * Null when balanced/unknown or superseded by a newer cash balance snapshot.
 */
export function buildAccountStatementGapLine(
  row: AccountStatementRow,
  formatLocale: string,
  copy: StatementGapCopy,
  cashOpening?: StatementCashOpeningSupersededInput | null,
): string | null {
  if (row.integrityStatus !== "gap") return null;
  if (isStatementGapSupersededByCashSnapshot(row, cashOpening)) return null;
  // Another currency is never compared with the EUR balance, and a file that
  // adds up by itself is never called wrong: only its own sum can show.
  if (!isEurStatementCurrency(row.currency)) {
    if (row.gapKind === "balance") return null;
    if (row.gapKind !== "file") {
      const fileGap = statementFileGap(row);
      if (fileGap != null && Math.abs(fileGap) <= STATEMENT_INTEGRITY_TOLERANCE)
        return null;
    }
  }
  const delta = formatMoney(
    Math.abs(row.integrityDelta),
    row.currency || DEFAULT_PORTFOLIO_BASE,
    true,
    formatLocale,
  );
  if (row.gapKind === "balance" && row.periodEnd) {
    const day = formatDateDayLongMonth(row.periodEnd, formatLocale);
    return row.integrityDelta < 0
      ? copy.more(delta, day)
      : copy.less(delta, day);
  }
  return copy.file(formatAccountStatementPeriodLabel(row, formatLocale), delta);
}

/** Open gaps in the viewed month (null: the year), newest per account. */
export function selectStatementGapsForPeriod(
  statements: readonly AccountStatementRow[],
  year: number,
  month: number | null | undefined,
): AccountStatementRow[] {
  const from = `${year}-${String(month ?? 1).padStart(2, "0")}`;
  const to = `${year}-${String(month ?? 12).padStart(2, "0")}`;
  const inPeriod = statements.filter((row) => {
    const start = row.periodStart ?? row.createdAt;
    const end = row.periodEnd ?? start;
    return start.slice(0, 7) <= to && end.slice(0, 7) >= from;
  });
  return [...latestStatementByAccountId(inPeriod).values()].filter(
    (row) => row.integrityStatus === "gap",
  );
}

/**
 * Latest statement per accountId (null account → ignored for account map).
 */
export function latestStatementByAccountId(
  statements: readonly AccountStatementRow[],
): Map<string, AccountStatementRow> {
  const map = new Map<string, AccountStatementRow>();
  const sorted = [...statements].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  for (const s of sorted) {
    if (!s.accountId) continue;
    if (!map.has(s.accountId)) map.set(s.accountId, s);
  }
  return map;
}

/** Overlay per-account latest closings (loan remaining) onto the statement map. */
export function overlayAccountStatementClosings(
  map: Map<string, AccountStatementRow>,
  closings: Readonly<Record<string, number | null>>,
): Map<string, AccountStatementRow> {
  const next = new Map(map);
  for (const [accountId, closing] of Object.entries(closings)) {
    const existing = next.get(accountId);
    if (existing) {
      next.set(accountId, { ...existing, closingBalance: closing });
      continue;
    }
    next.set(accountId, {
      id: `closing-${accountId}`,
      accountId,
      periodStart: null,
      periodEnd: null,
      openingBalance: null,
      closingBalance: closing,
      currency: "EUR",
      source: "ais",
      integrityStatus: "unknown",
      integrityDelta: 0,
      signedTxSum: null,
      txCount: 0,
      iban: null,
      multiStatement: false,
      fileLabel: null,
      createdAt: new Date(0).toISOString(),
    });
  }
  return next;
}

/**
 * Closing + as-of for Accounts / Fleet calm meta lines.
 * Prefers statement period end, then start, then created day.
 */
export function accountStatementClosingMeta(
  row: Pick<
    AccountStatementRow,
    "closingBalance" | "periodEnd" | "periodStart" | "createdAt"
  >,
): { closing: number | null; asOfDate: string | null } {
  const closing =
    typeof row.closingBalance === "number" &&
    Number.isFinite(row.closingBalance)
      ? row.closingBalance
      : null;
  const raw =
    row.periodEnd?.trim() ||
    row.periodStart?.trim() ||
    row.createdAt.slice(0, 10);
  const asOfDate =
    raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
  return { closing, asOfDate };
}
