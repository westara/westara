/** Confirm-sheet counts for the depot the captain actually picked. */

import type {
  ImportRowFlag,
  ImportRowManifestEntry,
  ImportRowStatus,
} from "@/lib/captain/core/types";
import type {
  ImportAccountOption,
  TransactionAccountMapping,
} from "@/lib/captain/import/import-transaction-accounts-shared";

export type TransactionImportFocus = {
  fileCount: number;
  /** Null until one depot is selected. */
  newCount: number | null;
  /** Trades already on the selected depot. In-file duplicates are not included. */
  duplicateCount: number | null;
};

function isWorkbookDuplicate(entry: ImportRowManifestEntry): boolean {
  return entry.flags.some((flag) => flag.code === "duplicate_workbook");
}

const ALREADY_ON_DEPOT: ImportRowFlag = {
  code: "duplicate_existing",
  message: "Already on this depot",
};

/** Satisfied by the depot select. The row should not keep asking for a link. */
const RESOLVED_ACCOUNT_LINK_FLAGS = new Set([
  "info_workbook_account",
  "info_account_assignment_required",
]);

function withoutResolvedAccountLink(
  flags: readonly ImportRowFlag[],
): ImportRowFlag[] {
  return flags.filter((flag) => !RESOLVED_ACCOUNT_LINK_FLAGS.has(flag.code));
}

function sameFlags(
  a: readonly ImportRowFlag[],
  b: readonly ImportRowFlag[],
): boolean {
  return a.length === b.length && a.every((flag, index) => flag === b[index]);
}

function flagsForAccount(
  entry: ImportRowManifestEntry,
  onAccount: boolean,
): ImportRowFlag[] {
  const rest = entry.flags.filter((flag) => flag.code !== "duplicate_existing");
  if (!onAccount) return rest;
  const existing = entry.flags.find(
    (flag) => flag.code === "duplicate_existing",
  );
  return existing ? [...rest, existing] : [...rest, ALREADY_ON_DEPOT];
}

function statusForAccountFlags(
  flags: ImportRowFlag[],
  onAccount: boolean,
): { status: ImportRowStatus; willImport: boolean } {
  if (
    onAccount ||
    flags.some(
      (flag) =>
        flag.code === "duplicate_workbook" || flag.code.startsWith("skipped_"),
    )
  ) {
    return { status: "skipped", willImport: false };
  }
  if (flags.some((flag) => flag.code.startsWith("suspicious_"))) {
    return { status: "suspicious", willImport: false };
  }
  if (flags.length > 0) return { status: "info", willImport: true };
  return { status: "clean", willImport: true };
}

/**
 * Row status for the depot the captain picked.
 * The preview's skipped badge is the first guess. This replaces it when
 * `duplicateOnAccountIds` says which depots already hold the trade.
 */
export function rowViewForAccount(
  entry: ImportRowManifestEntry,
  accountId: string | null,
): ImportRowManifestEntry {
  if (!accountId || entry.sheet !== "transactions") return entry;

  const linkedFlags = withoutResolvedAccountLink(entry.flags);
  if (
    !entry.duplicateOnAccountIds ||
    entry.status === "suspicious" ||
    isWorkbookDuplicate(entry)
  ) {
    if (sameFlags(linkedFlags, entry.flags)) return entry;
    if (entry.status === "info" && entry.willImport) {
      const next = statusForAccountFlags(linkedFlags, false);
      return { ...entry, ...next, flags: linkedFlags };
    }
    return { ...entry, flags: linkedFlags };
  }

  const onAccount = entry.duplicateOnAccountIds.includes(accountId);
  const flags = flagsForAccount({ ...entry, flags: linkedFlags }, onAccount);
  const next = statusForAccountFlags(flags, onAccount);
  if (
    next.status === entry.status &&
    next.willImport === entry.willImport &&
    flags.length === entry.flags.length &&
    flags.every((flag, index) => flag === entry.flags[index])
  ) {
    return entry;
  }
  return { ...entry, ...next, flags };
}

/** True when this row would be booked onto `accountId`. */
export function isNewImportRowForAccount(
  entry: ImportRowManifestEntry,
  accountId: string,
): boolean {
  if (entry.sheet !== "transactions") return false;
  if (entry.status === "suspicious") return false;
  if (isWorkbookDuplicate(entry)) return false;
  if (entry.duplicateOnAccountIds) {
    return !entry.duplicateOnAccountIds.includes(accountId);
  }
  return entry.willImport && entry.status !== "skipped";
}

export function transactionImportFocus(
  entries: ImportRowManifestEntry[] | undefined,
  accountId: string | null,
): TransactionImportFocus {
  const rows = (entries ?? []).filter(
    (entry) => entry.sheet === "transactions",
  );
  if (!accountId) {
    return { fileCount: rows.length, newCount: null, duplicateCount: null };
  }
  let newCount = 0;
  let duplicateCount = 0;
  for (const entry of rows) {
    if (entry.status === "suspicious" || isWorkbookDuplicate(entry)) continue;
    if (isNewImportRowForAccount(entry, accountId)) {
      newCount += 1;
      continue;
    }
    const stamped = entry.duplicateOnAccountIds;
    if (stamped?.includes(accountId)) {
      duplicateCount += 1;
      continue;
    }
    if (stamped == null && (entry.status === "skipped" || !entry.willImport)) {
      duplicateCount += 1;
    }
  }
  return { fileCount: rows.length, newCount, duplicateCount };
}

/** The one fleet account every mapped group points at, when there is one. */
export function soleMappedImportAccount(
  mapping: TransactionAccountMapping,
  accounts: ImportAccountOption[],
): ImportAccountOption | null {
  const ids = [...new Set(Object.values(mapping).filter(Boolean))];
  if (ids.length !== 1) return null;
  return accounts.find((account) => account.id === ids[0]) ?? null;
}

/**
 * The depot and new-trade count for the confirm button.
 * Null when the file has no transaction rows, or the groups do not share one depot.
 */
export function transactionImportCommitFocus(
  mapping: TransactionAccountMapping,
  accounts: ImportAccountOption[],
  entries: ImportRowManifestEntry[] | undefined,
): { account: ImportAccountOption; newCount: number } | null {
  const account = soleMappedImportAccount(mapping, accounts);
  if (!account || !entries?.some((entry) => entry.sheet === "transactions")) {
    return null;
  }
  const focus = transactionImportFocus(entries, account.id);
  if (focus.newCount == null) return null;
  return { account, newCount: focus.newCount };
}

export function summaryWithoutWorkbookAccount(
  summary: string,
  workbookKeys: readonly string[],
): string {
  const keys = [...workbookKeys]
    .map((key) => key.trim())
    .filter((key) => key.length > 0)
    .sort((a, b) => b.length - a.length);
  let next = summary;
  for (const key of keys) {
    const suffix = ` · ${key}`;
    if (next.endsWith(suffix)) next = next.slice(0, -suffix.length);
  }
  return next;
}

const IMPORT_TRADE_EUR_AMOUNT = /^(-?\d+(?:\.\d+)?) EUR$/;

/**
 * A transaction summary is `type · amount EUR · account`.
 * After the account suffix is removed, the confirm list can show
 * the side and the figure apart.
 */
export function splitImportTradeLine(summary: string): {
  type: string | null;
  amountEur: number | null;
} {
  const splitAt = summary.indexOf(" · ");
  if (splitAt <= 0) return { type: null, amountEur: null };
  const type = summary.slice(0, splitAt);
  const rest = summary.slice(splitAt + 3);
  const amountMatch = IMPORT_TRADE_EUR_AMOUNT.exec(rest);
  if (!amountMatch?.[1]) return { type, amountEur: null };
  const amountEur = Number(amountMatch[1]);
  if (!Number.isFinite(amountEur)) return { type, amountEur: null };
  return { type, amountEur };
}
