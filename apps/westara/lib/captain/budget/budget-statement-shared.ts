/**
 * Client-safe account statement types + display helpers.
 * "Statement check" — opening + txs = closing (not duplicate reconcile).
 */

import type {
  StatementIntegrityStatus,
  StatementIntegrityUnknownReason,
} from "@/lib/captain/budget/budget-statement-integrity-shared";
import {
  DEFAULT_FORMAT_LOCALE,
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

export type StatementCheckCopy = {
  label: string;
  balanced: string;
  gap: (delta: string) => string;
  unknownNoBalances: string;
  unknownPartial: string;
  unknownMulti: string;
  unknownCurrency: string;
  unknownEmpty: string;
  periodLine: (period: string, status: string) => string;
  lastImport: string;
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

export function statementStatusLabel(
  status: StatementIntegrityStatus,
  delta: number,
  copy: Pick<StatementCheckCopy, "balanced" | "gap" | "unknownNoBalances">,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
  currency?: string,
): string {
  if (status === "balanced") return copy.balanced;
  if (status === "gap") {
    return copy.gap(
      formatMoney(
        Math.abs(delta),
        currency?.trim() || DEFAULT_PORTFOLIO_BASE,
        true,
        formatLocale,
      ),
    );
  }
  return copy.unknownNoBalances;
}

export function statementUnknownReasonLabel(
  reason: StatementIntegrityUnknownReason | undefined,
  copy: StatementCheckCopy,
): string {
  switch (reason) {
    case "multi_statement":
      return copy.unknownMulti;
    case "partial_balances":
      return copy.unknownPartial;
    case "currency_mismatch":
      return copy.unknownCurrency;
    case "empty_input":
      return copy.unknownEmpty;
    default:
      return copy.unknownNoBalances;
  }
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

/**
 * Calm one-line trust chip: "Mar 2026 · Stimmt" / "Mar 2026 · Off by €12.00"
 * Prefer import/Actuals surfaces — not page-level Accounts chrome.
 */
export function buildAccountStatementTrustLine(
  row: AccountStatementRow,
  copy: StatementCheckCopy,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
  currency?: string,
): string {
  const period = formatAccountStatementPeriodLabel(row, formatLocale);
  const status = statementStatusLabel(
    row.integrityStatus,
    row.integrityDelta,
    copy,
    formatLocale,
    currency?.trim() || row.currency,
  );
  return copy.periodLine(period, status);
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

/**
 * Plain-language gap line for account rows (Accounts hub).
 * Null when balanced/unknown or superseded by a newer cash balance snapshot.
 */
export function buildAccountStatementGapLine(
  row: AccountStatementRow,
  formatLocale: string,
  formatLine: (period: string, delta: string) => string,
  currency?: string,
  cashOpening?: StatementCashOpeningSupersededInput | null,
): string | null {
  if (row.integrityStatus !== "gap") return null;
  if (isStatementGapSupersededByCashSnapshot(row, cashOpening)) return null;
  const period = formatAccountStatementPeriodLabel(row, formatLocale);
  const delta = formatMoney(
    Math.abs(row.integrityDelta),
    currency?.trim() || row.currency || DEFAULT_PORTFOLIO_BASE,
    true,
    formatLocale,
  );
  return formatLine(period, delta);
}

/**
 * Pick the best statement for a viewed year/month (or year-all).
 * Prefers period overlap, then most recent created_at.
 */
export function selectStatementForPeriod(
  statements: readonly AccountStatementRow[],
  year: number,
  month: number | null | undefined,
): AccountStatementRow | null {
  if (statements.length === 0) return null;

  const inPeriod = statements.filter((s) => {
    const start = s.periodStart ?? s.createdAt.slice(0, 10);
    const end = s.periodEnd ?? s.periodStart ?? start;
    const startY = Number(start.slice(0, 4));
    const endY = Number(end.slice(0, 4));
    if (startY > year || endY < year) return false;
    if (month == null) return true;
    const startM = Number(start.slice(5, 7));
    const endM = Number(end.slice(5, 7));
    // Inclusive month overlap within year (simple; multi-year spans rare)
    if (startY === year && endY === year) {
      return startM <= month && endM >= month;
    }
    if (startY === year) return startM <= month;
    if (endY === year) return endM >= month;
    return true;
  });

  const pool = inPeriod.length > 0 ? inPeriod : [...statements];
  return (
    [...pool].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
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
