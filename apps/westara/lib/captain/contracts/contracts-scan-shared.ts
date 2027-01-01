/**
 * Deterministic contract pattern scan — no LLM.
 * Same amount band for clustering and the sticky reject key.
 */

import { bankBookingHeadline } from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  isBudgetAccountTransferCategory,
  normalizeBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { cleanPayeeCore } from "@/lib/captain/budget/budget-rules-shared";
import {
  type ContractCadence,
  type ContractKind,
  contractKindFromCategory,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";

export type ContractScanBooking = {
  id: string;
  date: string;
  payee: string;
  amount: number;
  flow: "income" | "expense";
  category: string;
  transferPairId: string | null;
  contractId: string | null;
};

export type ContractScanSuggestion = {
  displayName: string;
  category: string | null;
  lastAmount: number;
  cadence: Extract<ContractCadence, "monthly" | "quarterly" | "yearly">;
  rejectKey: string;
  evidenceTransactionIds: string[];
  kindHint: ContractKind | null;
  confidence: number;
};

const MS_PER_DAY = 86_400_000;

/** Repeating spend that is not an obligation — flag on Actuals still works. */
const CONTRACT_SCAN_SKIP_CATEGORIES = new Set([
  "Groceries",
  "Restaurants",
  "Personal Care",
  "Clothing",
  "Traveling",
  "Gifts & Events",
  "Home & Repairs",
  "Projects",
  "Savings",
]);

export function isContractScanSkippedCategory(
  category: string | null | undefined,
): boolean {
  const trimmed = (category ?? "").trim();
  if (!trimmed) return false;
  return CONTRACT_SCAN_SKIP_CATEGORIES.has(
    normalizeBudgetCategory(trimmed, "expense"),
  );
}

/**
 * Merchant headline for matching and scan clusters.
 * Invoice lines (`Rechnung 76…`, EREF, IBAN) stay off the key so later
 * months of the same counterpart still meet.
 */
export function contractMerchantKey(payee: string | null | undefined): string {
  const visible = visibleContractName(payee, "");
  if (!visible) return "";
  const headline = bankBookingHeadline(visible).trim();
  const core = (cleanPayeeCore(headline) || headline).trim();
  return core.toLowerCase();
}

/** Cleaned payee for a contract name — never persist envelope ciphertext. */
export function contractDisplayNameFromPayee(payee: string): string {
  const visible = visibleContractName(payee, "");
  if (!visible) return "";
  const headline = bankBookingHeadline(visible).trim();
  return (
    cleanPayeeCore(headline) || headline || cleanPayeeCore(visible) || visible
  );
}

export function isUtilityContractCategory(
  category: string | null | undefined,
  kind?: ContractKind | null,
): boolean {
  if (kind === "utility") return true;
  return contractKindFromCategory(category) === "utility";
}

export function amountBandWidth(median: number, utility: boolean): number {
  const abs = Math.abs(median);
  if (utility) return Math.max(15, 0.3 * abs);
  return Math.max(2, 0.05 * abs);
}

export function amountsWithinBand(
  a: number,
  b: number,
  utility: boolean,
): boolean {
  const median = (Math.abs(a) + Math.abs(b)) / 2;
  return (
    Math.abs(Math.abs(a) - Math.abs(b)) <= amountBandWidth(median, utility)
  );
}

export type ContractRejectKeyParts = {
  core: string;
  cadence: ContractCadence;
  utility: boolean;
  medianAmount: number;
};

export type ContractScanExistingCluster = {
  payee: string;
  cadence: ContractCadence;
  medianAmount: number | null;
  utility: boolean;
  rejectKey?: string | null;
  live?: boolean;
};

function rejectKeyPayeeCore(payee: string): string {
  return contractMerchantKey(payee) || payee.trim().toLowerCase();
}

/** Stored reject keys may still carry the old remittance core. */
function sameMerchantCore(storedCore: string, payee: string): boolean {
  const current = rejectKeyPayeeCore(payee);
  if (!current || storedCore === current) return storedCore === current;
  const storedMerchant = contractMerchantKey(storedCore) || storedCore;
  return storedMerchant === current;
}

function formatRejectMedian(medianAmount: number): string {
  return Math.abs(medianAmount).toFixed(2);
}

export function buildContractRejectKey(input: {
  payee: string;
  cadence: ContractCadence;
  medianAmount: number;
  utility: boolean;
}): string {
  const core = rejectKeyPayeeCore(input.payee);
  return `${core}|${input.cadence}|${input.utility ? "u" : "d"}|${formatRejectMedian(input.medianAmount)}`;
}

export function parseContractRejectKey(
  key: string | null | undefined,
): ContractRejectKeyParts | null {
  if (!key) return null;
  const parts = key.split("|");
  if (parts.length < 4) return null;
  const medianRaw = parts[parts.length - 1];
  const flag = parts[parts.length - 2];
  const cadence = parts[parts.length - 3];
  const core = parts.slice(0, parts.length - 3).join("|");
  if (!core || !isAnyCadence(cadence)) return null;
  if (flag !== "u" && flag !== "d") return null;
  const medianAmount = Number(medianRaw);
  if (!Number.isFinite(medianAmount)) return null;
  return {
    core,
    cadence: cadence as ContractCadence,
    utility: flag === "u",
    medianAmount,
  };
}

function isAnyCadence(value: string): value is ContractCadence {
  return (
    value === "weekly" ||
    value === "monthly" ||
    value === "quarterly" ||
    value === "yearly" ||
    value === "irregular"
  );
}

function clusterIdentityMatches(
  cluster: {
    payee: string;
    cadence: ContractCadence;
    medianAmount: number;
    utility: boolean;
  },
  candidate: {
    core: string;
    cadence: ContractCadence;
    utility: boolean;
    medianAmount: number;
  },
): boolean {
  if (!sameMerchantCore(candidate.core, cluster.payee)) return false;
  if (candidate.cadence !== cluster.cadence) return false;
  if (candidate.utility !== cluster.utility) return false;
  return amountsWithinBand(
    candidate.medianAmount,
    cluster.medianAmount,
    cluster.utility,
  );
}

/** Sticky reject / live overlay: same payee + cadence + amount band, not rounded euros. */
export function rejectKeyBlocksCluster(
  keys: Iterable<string>,
  cluster: {
    payee: string;
    cadence: ContractCadence;
    medianAmount: number;
    utility: boolean;
  },
): boolean {
  const exact = buildContractRejectKey(cluster);
  for (const key of keys) {
    if (key === exact) return true;
    const parsed = parseContractRejectKey(key);
    if (!parsed) continue;
    if (clusterIdentityMatches(cluster, parsed)) return true;
  }
  return false;
}

export function existingClusterBlocksSuggestion(
  existing: readonly ContractScanExistingCluster[],
  cluster: {
    payee: string;
    cadence: ContractCadence;
    medianAmount: number;
    utility: boolean;
  },
): boolean {
  const keys = existing
    .map((row) => row.rejectKey)
    .filter((key): key is string => Boolean(key));
  if (rejectKeyBlocksCluster(keys, cluster)) return true;
  return existing.some((row) => {
    if (row.live === false) return false;
    if (row.medianAmount == null || !Number.isFinite(row.medianAmount)) {
      return false;
    }
    return clusterIdentityMatches(cluster, {
      core: rejectKeyPayeeCore(row.payee),
      cadence: row.cadence,
      utility: row.utility,
      medianAmount: row.medianAmount,
    });
  });
}

/**
 * Greedy amount-band groups (same helper as attach / reject).
 * Two Telekom medians outside one band → two clusters; variable Strom stays one.
 */
export function clusterBookingsByAmountBand<T extends { amount: number }>(
  bookings: readonly T[],
  utility: boolean,
): T[][] {
  const remaining = [...bookings].sort(
    (a, b) => Math.abs(a.amount) - Math.abs(b.amount),
  );
  const clusters: T[][] = [];
  while (remaining.length > 0) {
    const seed = remaining.shift();
    if (!seed) break;
    const cluster: T[] = [seed];
    let grew = true;
    while (grew) {
      grew = false;
      const med = median(cluster.map((row) => row.amount));
      for (let i = remaining.length - 1; i >= 0; i -= 1) {
        const row = remaining[i];
        if (!row) continue;
        if (!amountsWithinBand(row.amount, med, utility)) continue;
        cluster.push(row);
        remaining.splice(i, 1);
        grew = true;
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

function daysBetween(a: Date, b: Date): number {
  return Math.round(Math.abs(b.getTime() - a.getTime()) / MS_PER_DAY);
}

function cadenceFromGap(
  days: number,
): Extract<ContractCadence, "monthly" | "quarterly" | "yearly"> | null {
  if (days >= 28 && days <= 31) return "monthly";
  if (days >= 90 && days <= 92) return "quarterly";
  if (days >= 355 && days <= 375) return "yearly";
  return null;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const left = sorted[mid - 1];
  const right = sorted[mid];
  if (sorted.length % 2 === 0 && left != null && right != null) {
    return (left + right) / 2;
  }
  return right ?? 0;
}

const MIN_SCAN_HISTORY_DAYS = 90;

/** First and last day of bookings a contract could be found in. */
export type ContractScanHistory = { from: string; to: string };

/** Bookings of this category and kind can be a contract at all. */
function isContractScanCategory(category: string): boolean {
  return (
    !isBudgetAccountTransferCategory(category) &&
    !isContractScanSkippedCategory(category)
  );
}

/** Days per category, skipped categories left out. Null: no such booking. */
export function contractScanHistory(
  spans: readonly { category: string; first: string; last: string }[],
): ContractScanHistory | null {
  const eligible = spans.filter((span) =>
    isContractScanCategory(span.category),
  );
  const from = eligible.map((span) => span.first).sort()[0];
  const to = eligible
    .map((span) => span.last)
    .sort()
    .at(-1);
  return from && to ? { from, to } : null;
}

/** Under 90 days the scan finds nothing, however regular the payments are. */
export function contractScanHistoryTooShort(
  history: ContractScanHistory,
): boolean {
  const from = parseIsoDate(history.from);
  const to = parseIsoDate(history.to);
  return !from || !to || daysBetween(from, to) < MIN_SCAN_HISTORY_DAYS;
}

/**
 * Worth asking the captain about: charged in three different months, or
 * exactly twice, the same amount to the cent on the same day of two different
 * months. The scan keeps weaker finds on the contracts page, and the next
 * charge can bring them up to this.
 */
export function chargesLookRecurring(
  charges: readonly { date: string; amount: number }[],
): boolean {
  const months = new Set(charges.map((charge) => charge.date.slice(0, 7)));
  if (months.size >= 3) return true;
  const [a, b] = charges;
  return (
    charges.length === 2 &&
    months.size === 2 &&
    a.date.slice(8, 10) === b.date.slice(8, 10) &&
    Math.round(Math.abs(a.amount) * 100) ===
      Math.round(Math.abs(b.amount) * 100)
  );
}

/** What a scan left behind, for the import's last page. */
export type ContractScanSummary = {
  /** Recurring suggestions waiting for a yes, earlier ones included. */
  waiting: number;
  /** Set when the book has no contract yet and too few days to find one. */
  tooShort: ContractScanHistory | null;
};

function suggestionFromCluster(
  cluster: ContractScanBooking[],
  rejectedKeys: ReadonlySet<string>,
  existing: readonly ContractScanExistingCluster[],
): ContractScanSuggestion | null {
  const dated = cluster
    .map((row) => ({ row, date: parseIsoDate(row.date) }))
    .filter((item): item is { row: ContractScanBooking; date: Date } =>
      Boolean(item.date),
    )
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  if (dated.length < 2) return null;

  const gaps: {
    cadence: Extract<ContractCadence, "monthly" | "quarterly" | "yearly">;
  }[] = [];
  for (let i = 1; i < dated.length; i += 1) {
    const prev = dated[i - 1];
    const next = dated[i];
    if (!prev || !next) continue;
    const cadence = cadenceFromGap(daysBetween(prev.date, next.date));
    if (cadence) gaps.push({ cadence });
  }
  if (gaps.length === 0) return null;

  const cadenceCounts = new Map<string, number>();
  for (const gap of gaps) {
    cadenceCounts.set(gap.cadence, (cadenceCounts.get(gap.cadence) ?? 0) + 1);
  }
  let cadence: Extract<
    ContractCadence,
    "monthly" | "quarterly" | "yearly"
  > | null = null;
  let best = 0;
  for (const [key, count] of cadenceCounts) {
    if (count > best && isScanCadence(key)) {
      best = count;
      cadence = key;
    }
  }
  if (!cadence) return null;

  const lastDated = dated[dated.length - 1];
  if (!lastDated) return null;
  const last = lastDated.row;
  const utility = isUtilityContractCategory(last.category);
  const med = median(dated.map((item) => item.row.amount));
  const clusterInput = {
    payee: last.payee,
    cadence,
    medianAmount: med,
    utility,
  };
  if (rejectKeyBlocksCluster(rejectedKeys, clusterInput)) return null;
  if (existingClusterBlocksSuggestion(existing, clusterInput)) return null;

  return {
    displayName: contractDisplayNameFromPayee(last.payee) || last.payee,
    category: last.category || null,
    lastAmount: last.amount,
    cadence,
    rejectKey: buildContractRejectKey(clusterInput),
    evidenceTransactionIds: dated.map((item) => item.row.id),
    kindHint: contractKindFromCategory(last.category),
    confidence: Math.min(0.95, 0.45 + dated.length * 0.1 + best * 0.05),
  };
}

export function scanContractSuggestions(input: {
  bookings: readonly ContractScanBooking[];
  rejectedKeys: ReadonlySet<string>;
  windowStart: string;
  windowEnd: string;
  existing?: readonly ContractScanExistingCluster[];
}): ContractScanSuggestion[] {
  const start = parseIsoDate(input.windowStart);
  const end = parseIsoDate(input.windowEnd);
  if (!start || !end) return [];
  if (daysBetween(start, end) < MIN_SCAN_HISTORY_DAYS) return [];

  const eligible = input.bookings.filter((row) => {
    if (row.flow !== "expense") return false;
    if (row.contractId) return false;
    if (row.transferPairId) return false;
    if (!isContractScanCategory(row.category)) return false;
    if (!Number.isFinite(row.amount) || row.amount <= 0) return false;
    const date = parseIsoDate(row.date);
    if (!date) return false;
    return date >= start && date <= end;
  });

  const datedEligible = eligible
    .map((row) => parseIsoDate(row.date))
    .filter((date): date is Date => Boolean(date))
    .sort((a, b) => a.getTime() - b.getTime());
  const first = datedEligible[0];
  const last = datedEligible[datedEligible.length - 1];
  if (!first || !last || daysBetween(first, last) < MIN_SCAN_HISTORY_DAYS) {
    return [];
  }

  const byPayee = new Map<string, ContractScanBooking[]>();
  for (const row of eligible) {
    const key = contractMerchantKey(row.payee);
    if (!key) continue;
    const list = byPayee.get(key) ?? [];
    list.push(row);
    byPayee.set(key, list);
  }

  const existing = input.existing ?? [];
  const suggestions: ContractScanSuggestion[] = [];

  for (const group of byPayee.values()) {
    if (group.length < 2) continue;
    const utility = isUtilityContractCategory(group[0]?.category ?? null);
    for (const cluster of clusterBookingsByAmountBand(group, utility)) {
      const suggestion = suggestionFromCluster(
        cluster,
        input.rejectedKeys,
        existing,
      );
      if (suggestion) suggestions.push(suggestion);
    }
  }

  return suggestions;
}

function isScanCadence(
  value: string,
): value is Extract<ContractCadence, "monthly" | "quarterly" | "yearly"> {
  return value === "monthly" || value === "quarterly" || value === "yearly";
}

/** Inbox collapses suggestions that share a reject key into one row. */
export function collapseSuggestionsByRejectKey(
  rows: readonly ContractScanSuggestion[],
): ContractScanSuggestion[] {
  const byKey = new Map<string, ContractScanSuggestion>();
  for (const row of rows) {
    const existing = byKey.get(row.rejectKey);
    if (!existing) {
      byKey.set(row.rejectKey, row);
      continue;
    }
    byKey.set(row.rejectKey, {
      ...existing,
      evidenceTransactionIds: [
        ...new Set([
          ...existing.evidenceTransactionIds,
          ...row.evidenceTransactionIds,
        ]),
      ],
      lastAmount: row.lastAmount,
    });
  }
  return [...byKey.values()];
}
