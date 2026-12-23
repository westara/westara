"use client";

import type { BankCsvImportAccountModel } from "@/hooks/use-bank-csv-import-account";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { invalidateAccountsPickerCache } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { parseOptionalBalance } from "@/lib/captain/ai/bank-csv-import-ui-shared";
import {
  bankFormatLabel,
  isCamtFormat,
} from "@/lib/captain/ai/bank-csv-parsers";
import type { BankCsvPersistResult } from "@/lib/captain/ai/bank-csv-persist-shared";
import type {
  BankCsvSavePlan,
  BankStatementSummary,
  BankTransactionPeriod,
} from "@/lib/captain/ai/bank-csv-shared";
import { countCrossAccountImportWarning } from "@/lib/captain/ai/bank-csv-shared";
import { formatBankImportStatementAmount } from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import type {
  BankImportSaved,
  BankImportSavedBalance,
} from "@/lib/captain/budget/bank-import-saved-shared";
import { buildBankImportAccountIdentityPatch } from "@/lib/captain/budget/budget-import-label-shared";
import type { BankImportStatementEnvelope } from "@/lib/captain/budget/budget-statement-shared";
import { fetchBudgetTransactions } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { scanHouseholdContractsClient } from "@/lib/captain/contracts/contracts-api-client";
import type { ContractScanSummary } from "@/lib/captain/contracts/contracts-scan-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
  withHouseholdPersonQuery,
} from "@/lib/household/ledger-scope-shared";

/** Period-scoped fetch for impact analysis — never load the full ledger. */
export async function fetchExistingForImpactPeriods(
  periods: BankTransactionPeriod[],
  signal?: AbortSignal,
): Promise<BudgetTransactionRow[]> {
  if (periods.length === 0) return [];
  const byId = new Map<string, BudgetTransactionRow>();
  await Promise.all(
    periods.map(async (period) => {
      const rows = await fetchBudgetTransactions(
        {
          year: period.year,
          month: period.month,
          importImpact: true,
        },
        signal ? { signal } : undefined,
      );
      for (const row of rows) byId.set(row.id, row);
    }),
  );
  return [...byId.values()];
}

/**
 * Max ISO booking date of loaded ledger rows on this account (H1a latest
 * booking date). Until that ledger is loaded the statement is not eligible.
 */
export function latestLedgerBookingDateForAccount(
  ledger: readonly { accountId?: string | null; date: string }[] | null,
  accountId: string,
): string | null {
  const id = accountId.trim();
  if (!ledger || !id) return null;
  let latest: string | null = null;
  for (const row of ledger) {
    if ((row.accountId?.trim() || "") !== id) continue;
    const date = String(row.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (latest == null || date > latest) latest = date;
  }
  return latest;
}

/** The bank a file names or whose layout it has. "CSV" and "CAMT" are no bank. */
function bankNameOfFile(summary: BankStatementSummary | null): string | null {
  if (!summary) return null;
  const named = summary.institutionName?.trim();
  if (named) return named;
  return summary.isCamt || summary.format === "generic"
    ? null
    : bankFormatLabel(summary.format);
}

/** Everything the last page of the sheet says about this import. */
export function buildSavedBankImport(input: {
  plan: BankCsvSavePlan;
  outcome: BankCsvPersistResult;
  cashOnly: boolean;
  accountId: string | null;
  accountName: string | null;
  parseSummary: BankStatementSummary | null;
  integrity: BankImportSaved["integrity"];
  balance: BankImportSavedBalance;
  balanceBlocked: boolean;
  bookingsHref: string | null;
}): BankImportSaved {
  const { outcome, parseSummary } = input;
  const from = parseSummary?.dateRangeStart;
  const to = parseSummary?.dateRangeEnd;
  return {
    accountId: input.accountId,
    accountName: input.accountName,
    bankLabel: bankNameOfFile(parseSummary),
    period: !input.cashOnly && from && to ? { from, to } : null,
    cashOnly: input.cashOnly,
    created: outcome.created,
    expenseCount: outcome.expenseLineCount,
    incomeCount: outcome.incomeLineCount,
    totals: outcome.createdTotals ?? {
      expenseTotal: 0,
      incomeTotal: 0,
      categorizedCount: 0,
    },
    skipped: outcome.skipped,
    updated: outcome.updated,
    replaced: outcome.replaced,
    linked: outcome.linked,
    unreadable: outcome.conversionFailed,
    failed: outcome.failed,
    starterRules: outcome.starterRulesCreated,
    integrity: input.integrity,
    balance: input.balance,
    balanceBlocked: input.balanceBlocked,
    bookingsHref: input.bookingsHref,
  };
}

/**
 * Native default for the card-balance confirm only (#388 S3-4, unchanged).
 * The stale-force confirm uses the sheet AlertDialog (#360 S3-6).
 */
function nativeCardConfirm(message: string): boolean {
  if (typeof window === "undefined") return false;
  return window.confirm(message);
}

/** ICU values for `bankCsv.saveSection.fleetCashCardConfirm`. */
export type CardFleetCashConfirmValues = {
  account: string;
  last4: string;
  hasLast4: "yes" | "no";
  amount: string;
  date: string;
};

/**
 * Explicit captain confirm before a card balance is written to Fleet cash.
 * True when no card confirm is needed or the captain agrees. Fails closed
 * when the figures to show are missing.
 */
export function confirmCardFleetCash(input: {
  requiresCardConfirm: boolean;
  accountName: string | null;
  ibanLast4: string | null | undefined;
  closing: number | null;
  asOfDate: string | null;
  formatLocale: string;
  message: (values: CardFleetCashConfirmValues) => string;
  confirm?: (message: string) => boolean;
}): boolean {
  if (!input.requiresCardConfirm) return true;
  if (input.closing == null || !input.asOfDate) return false;
  const last4 = (input.ibanLast4?.trim() ?? "").slice(-4);
  const text = input.message({
    account: input.accountName?.trim() ?? "",
    last4,
    hasLast4: last4 ? "yes" : "no",
    amount: formatBankImportStatementAmount(input.closing, input.formatLocale),
    date: formatDate(input.asOfDate, input.formatLocale),
  });
  return (input.confirm ?? nativeCardConfirm)(text);
}

type CrossAccountWarningInput = Parameters<
  typeof countCrossAccountImportWarning
>[0];

/** H5 warn-only hint input from the save hook (no new query). */
export function crossAccountWarningForImport(input: {
  rows: CrossAccountWarningInput["rows"];
  ledgerExisting: CrossAccountWarningInput["existing"] | null;
  creatingFromFile: boolean;
  importAccountId: string;
  importAccounts: readonly { id: string; name: string }[];
  /** Signed-in user from the session already on the client (no new query). */
  viewerUserId?: string | null;
}): ReturnType<typeof countCrossAccountImportWarning> | null {
  const { rows, ledgerExisting, creatingFromFile, importAccountId } = input;
  if (!ledgerExisting || creatingFromFile || !importAccountId.trim()) {
    return null;
  }
  const person =
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get(HOUSEHOLD_PERSON_QUERY);
  const filter = parseHouseholdPersonFilter(person);
  return countCrossAccountImportWarning({
    rows,
    existing: ledgerExisting,
    importAccountId: importAccountId.trim(),
    accountNames: new Map(
      input.importAccounts.map((account) => [account.id, account.name]),
    ),
    // Accounts and ledger both load under the person filter, so only
    // accounts the viewer sees there can match.
    visibleAccountIds: new Set(
      input.importAccounts.map((account) => account.id),
    ),
    personFilter: filter.kind,
    // Under "Me" a row of another member never counts (#360 S3-10).
    viewerUserId: input.viewerUserId?.trim() || null,
  });
}

/** Footer Save tooltip when Save is disabled (kept out of the save hook for the line cap). */
export function bankImportSaveDisabledTitle(input: {
  ibanGate: { ok: boolean; code?: string };
  creatingFromFile: boolean;
  importAccountId: string;
  accountOptionCount: number;
  noopImpact: string | null;
  saveSection: {
    accountMixedStatementRefuse: string;
    accountIbanMismatchRefuse: string;
    accountEmpty: string;
    accountRequired: string;
  };
}): string | undefined {
  const { saveSection } = input;
  if (!input.ibanGate.ok) {
    return input.ibanGate.code === "mixed_statement"
      ? saveSection.accountMixedStatementRefuse
      : saveSection.accountIbanMismatchRefuse;
  }
  if (!input.creatingFromFile && !input.importAccountId.trim()) {
    return input.accountOptionCount === 0
      ? saveSection.accountEmpty
      : saveSection.accountRequired;
  }
  return input.noopImpact ?? undefined;
}

/**
 * Best-effort: fill empty IBAN / name on the selected Captain account from
 * CAMT meta. Non-blocking; the import already succeeded.
 */
export function patchBankImportAccountIdentity(input: {
  accountId: string | null;
  parseSummary: BankStatementSummary | null;
  importAccounts: readonly AccountSettingsRow[];
}): void {
  const { accountId, parseSummary } = input;
  if (!accountId || !parseSummary) return;
  const target = input.importAccounts.find((a) => a.id === accountId);
  if (!target) return;
  const identityPatch = buildBankImportAccountIdentityPatch(
    {
      institutionName: target.institutionName,
      iban: target.iban,
      ibanLast4: target.ibanLast4,
      ownerLabel: target.ownerLabel,
    },
    {
      institutionName: parseSummary.institutionName,
      iban: parseSummary.iban,
      accountName: parseSummary.accountName,
    },
  );
  if (!identityPatch) return;
  void captainFetchJson(
    withHouseholdPersonQuery(`/api/settings/accounts/${accountId}`),
    { method: "PATCH", body: JSON.stringify(identityPatch) },
  )
    .then(() => invalidateAccountsPickerCache())
    .catch(() => {
      // non-blocking — import already succeeded
    });
}

/** Statement envelope for the budget persist (kept out of the save hook for the line cap). */
export function buildBankImportStatementEnvelope(input: {
  parseSummary: BankStatementSummary | null;
  effectiveIntegrity: BankCsvImportAccountModel["effectiveIntegrity"];
  manualOpening: string;
  manualClosing: string;
  importAccountId: string;
}): BankImportStatementEnvelope | null {
  const { parseSummary, effectiveIntegrity, manualOpening, manualClosing } =
    input;
  const importAccountId = input.importAccountId;
  if (!parseSummary || !effectiveIntegrity) return null;
  const openManual = parseOptionalBalance(manualOpening);
  const closeManual = parseOptionalBalance(manualClosing);
  const hasManual = openManual != null && closeManual != null;
  const camt = isCamtFormat(parseSummary.format);
  const source = hasManual ? "csv_manual" : camt ? "camt" : "csv";
  const accountId = importAccountId.trim() || null;
  // Opening/closing from manual override or parse (may be null → unknown status)
  return {
    opening: hasManual ? openManual : (effectiveIntegrity.opening ?? null),
    closing: hasManual ? closeManual : (effectiveIntegrity.closing ?? null),
    currency: effectiveIntegrity.currency ?? "EUR",
    periodStart: parseSummary.periodStart,
    periodEnd: parseSummary.periodEnd,
    iban: parseSummary.iban,
    multiStatement:
      parseSummary.multiStatement ||
      effectiveIntegrity.reason === "multi_statement",
    source,
    integrityStatus: effectiveIntegrity.status,
    integrityDelta: effectiveIntegrity.delta,
    signedTxSum: effectiveIntegrity.signedTxSum,
    txCount: effectiveIntegrity.txCount,
    fileLabel: parseSummary.badgeLabel,
    accountName: parseSummary.accountName,
    accountId,
  };
}

/**
 * New bookings may hold contracts. Without an answer the last page only
 * misses one line, so a failure stays silent.
 */
export async function lookForContractsAfterSave(input: {
  enabled: boolean;
  created: number;
  onSummary: (summary: ContractScanSummary) => void;
  /** Suggestions wait: the captain may already be on the overview. */
  onFound?: () => void;
}): Promise<void> {
  if (!input.enabled || input.created <= 0) return;
  const scan = await scanHouseholdContractsClient().catch(() => null);
  if (!scan) return;
  input.onSummary(scan.summary);
  if (scan.summary.waiting > 0) input.onFound?.();
}
