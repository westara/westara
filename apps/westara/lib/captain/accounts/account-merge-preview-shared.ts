/**
 * Client-safe account-merge preview. No DB, no secrets, no booking notes.
 */

import { storedAccountIbanLast4 } from "@/lib/captain/accounts/account-iban-shared";
import {
  type AccountMergeAccount,
  type AccountMergeBooking,
  type AccountMergePlan,
  type AccountMergeResolution,
  accountMergeKindOf,
  accountMergeKindsCompatible,
} from "@/lib/captain/accounts/account-merge-shared";

export type AccountMergeOpenBatch = {
  id: string;
  keepAccountId: string;
  dropAccountId: string;
  createdAt: string;
  restoreUntil: string;
};

export type AccountMergePreviewChoice = {
  id: string;
  date: string;
  amountCents: number;
  label: string;
};

export type AccountMergePreview = {
  keepAccountId: string;
  dropAccountId: string;
  keepName: string;
  dropName: string;
  keepCreatedAt: string;
  dropCreatedAt: string;
  keepBookingCount: number;
  dropBookingCount: number;
  keepHasLiveLink: boolean;
  dropHasLiveLink: boolean;
  windowStart: string | null;
  windowEnd: string | null;
  windowDays: number | null;
  pairCount: number;
  moveCount: number;
  ambiguous: AccountMergePreviewChoice[];
  balanceCents: number | null;
  balanceAsOf: string | null;
  contractCount: number;
  ruleCount: number;
  receiptCount: number;
};

const LABEL_MAX = 80;

function bookingLabel(row: AccountMergeBooking): string {
  const text = (row.bankPayee?.trim() || row.payee || "").trim();
  return text.length > LABEL_MAX ? text.slice(0, LABEL_MAX) : text;
}

function bookingCount(
  rows: readonly AccountMergeBooking[],
  accountId: string,
): number {
  return rows.filter(
    (row) => row.accountId === accountId && row.splitRole !== "leg",
  ).length;
}

/** Drop accounts hidden while an undo window is still open. */
export function accountMergeHiddenDropIds(
  batches: readonly {
    dropAccountId: string;
    restoreUntil: string;
    restoredAt?: string | null;
    purgedAt?: string | null;
  }[],
  nowMs = Date.now(),
): string[] {
  const ids: string[] = [];
  for (const batch of batches) {
    if (!batch.dropAccountId || batch.restoredAt || batch.purgedAt) continue;
    const until = Date.parse(batch.restoreUntil);
    if (!Number.isFinite(until) || until <= nowMs) continue;
    ids.push(batch.dropAccountId);
  }
  return ids;
}

type AccountMergeUiRow = {
  id: string;
  accountType: string;
  nativeCurrency: string;
  productKind?: string | null;
  iban?: string | null;
  ibanLast4?: string | null;
  hasBankLink?: boolean;
  liveBookSources?: {
    ais?: boolean;
    etoro?: boolean;
    wealthapi?: boolean;
    ibkr?: boolean;
  };
};

function uiHasBrokerSource(row: AccountMergeUiRow): boolean {
  const sources = row.liveBookSources;
  return Boolean(sources?.etoro || sources?.wealthapi || sources?.ibkr);
}

function uiHasBankLink(row: AccountMergeUiRow): boolean {
  return Boolean(row.hasBankLink ?? row.liveBookSources?.ais);
}

/**
 * Stored last-4, or the last four of a legacy plaintext IBAN. Sealed `enc:`
 * values and non-IBAN strings never yield a tail.
 */
function uiIbanLast4(row: AccountMergeUiRow): string | null {
  return storedAccountIbanLast4(row)?.toUpperCase() ?? null;
}

/**
 * Accounts offered as merge partners. No broker links, IBAN last-4s never
 * disagree, and two bank-linked accounts need the same non-empty last-4.
 * The server then applies the duplicate-account rule.
 */
export function accountMergeUiCandidate(
  opened: AccountMergeUiRow,
  other: AccountMergeUiRow & { isActive: boolean },
): boolean {
  if (other.id === opened.id || !other.isActive) return false;
  if (
    opened.nativeCurrency.trim().toUpperCase() !==
    other.nativeCurrency.trim().toUpperCase()
  ) {
    return false;
  }
  if (
    !accountMergeKindsCompatible(
      accountMergeKindOf(opened),
      accountMergeKindOf(other),
    )
  ) {
    return false;
  }
  if (uiHasBrokerSource(opened) || uiHasBrokerSource(other)) return false;
  const openedLast4 = uiIbanLast4(opened);
  const otherLast4 = uiIbanLast4(other);
  if (openedLast4 && otherLast4 && openedLast4 !== otherLast4) return false;
  if (uiHasBankLink(opened) && uiHasBankLink(other)) {
    return Boolean(openedLast4 && openedLast4 === otherLast4);
  }
  return true;
}

export function accountMergeChoicesReady(
  ambiguousIds: readonly string[],
  resolutions: Readonly<Record<string, AccountMergeResolution | undefined>>,
): boolean {
  return ambiguousIds.every(
    (id) =>
      resolutions[id] === "keep_both" || resolutions[id] === "drop_incoming",
  );
}

export type AccountMergeErrorCopyKey =
  | "refusedKind"
  | "refusedCurrency"
  | "refusedOwner"
  | "needChoice"
  | "couldNot";

export function accountMergeErrorCopyKey(
  code: string | undefined,
): AccountMergeErrorCopyKey {
  switch (code) {
    case "ACCOUNT_MERGE_CURRENCY":
    case "MERGE_CURRENCY_MISMATCH":
      return "refusedCurrency";
    case "ACCOUNT_MERGE_KIND":
    case "ACCOUNT_MERGE_PRODUCT":
    case "ACCOUNT_MERGE_IBAN":
    case "ACCOUNT_MERGE_LINKED":
    case "MERGE_REFUSED":
      return "refusedKind";
    case "ACCOUNT_MERGE_OWNER":
    case "MERGE_OWNER":
      return "refusedOwner";
    case "ACCOUNT_MERGE_AMBIGUOUS":
    case "MERGE_AMBIGUOUS":
      return "needChoice";
    default:
      return "couldNot";
  }
}

export function buildAccountMergePreview(
  plan: AccountMergePlan,
  keep: AccountMergeAccount,
  drop: AccountMergeAccount,
  rows: readonly AccountMergeBooking[],
): AccountMergePreview | null {
  if (!plan.ok) return null;
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ambiguous: AccountMergePreviewChoice[] = [];
  for (const group of plan.ambiguous) {
    for (const id of group.rowIds) {
      const row = byId.get(id);
      if (!row || row.accountId !== drop.id) continue;
      ambiguous.push({
        id: row.id,
        date: row.date,
        amountCents: row.amountCents,
        label: bookingLabel(row),
      });
    }
  }
  return {
    keepAccountId: keep.id,
    dropAccountId: drop.id,
    keepName: keep.name,
    dropName: drop.name,
    keepCreatedAt: keep.createdAt,
    dropCreatedAt: drop.createdAt,
    keepBookingCount: bookingCount(rows, keep.id),
    dropBookingCount: bookingCount(rows, drop.id),
    keepHasLiveLink: Boolean(keep.hasLiveLink),
    dropHasLiveLink: Boolean(drop.hasLiveLink),
    windowStart: plan.window?.start ?? null,
    windowEnd: plan.window?.end ?? null,
    windowDays: plan.window?.days ?? null,
    pairCount: plan.pairs.length,
    moveCount: plan.moves.length,
    ambiguous,
    balanceCents: plan.balanceSource?.amountCents ?? null,
    balanceAsOf: plan.balanceSource?.asOf ?? null,
    contractCount: plan.refs.contracts.length,
    ruleCount: plan.refs.rules.length,
    receiptCount: plan.refs.receipts.length,
  };
}
