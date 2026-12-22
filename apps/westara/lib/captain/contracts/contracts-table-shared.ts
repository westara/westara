import {
  monthlyCommittedFromLastSeen,
  yearlyPaymentFromLastSeen,
} from "@/lib/captain/contracts/contracts-committed-shared";
import {
  contractLastDebitIso,
  contractSeenCount,
} from "@/lib/captain/contracts/contracts-row-flags-shared";
import {
  CONTRACT_CADENCES,
  CONTRACT_STATUSES,
  type ContractCadence,
  type ContractStatus,
  type HouseholdContractRow,
  newestEvidenceBooking,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import {
  categoryIsLoanInstallment,
  LOAN_INSTALLMENT_CATEGORY,
} from "@/lib/captain/contracts/loan-obligation-links-shared";

export type ContractTableSortKey =
  | "name"
  | "status"
  | "cadence"
  | "seen"
  | "lastCharge"
  | "nextCharge"
  | "lastAmount"
  | "yearlyPayment";

export const CONTRACT_TABLE_SORT_DEFAULT: ContractTableSortKey = "name";

/** First click on these keys sorts high / recent first. Next stays soonest-first. */
export const CONTRACT_TABLE_SORT_DEFAULT_DESC: readonly ContractTableSortKey[] =
  ["seen", "lastCharge", "lastAmount", "yearlyPayment"];

export type ContractListView = "list" | "category";

export const CONTRACT_LIST_VIEW_DEFAULT: ContractListView = "list";

export const CONTRACT_LIST_VIEW_STORAGE_KEY = "captain.contracts.list-view.v1";

const CONTRACT_LIST_VIEW_CHANGE_EVENT = "captain-contracts-list-view-change";

export function parseContractListView(
  value: string | null | undefined,
): ContractListView | null {
  if (value === "list" || value === "category") return value;
  return null;
}

export function readContractListView(): ContractListView {
  if (typeof window === "undefined") return CONTRACT_LIST_VIEW_DEFAULT;
  try {
    return (
      parseContractListView(
        window.localStorage.getItem(CONTRACT_LIST_VIEW_STORAGE_KEY),
      ) ?? CONTRACT_LIST_VIEW_DEFAULT
    );
  } catch {
    return CONTRACT_LIST_VIEW_DEFAULT;
  }
}

export function subscribeContractListView(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(CONTRACT_LIST_VIEW_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(CONTRACT_LIST_VIEW_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function writeContractListView(mode: ContractListView): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONTRACT_LIST_VIEW_STORAGE_KEY, mode);
    window.dispatchEvent(new Event(CONTRACT_LIST_VIEW_CHANGE_EVENT));
  } catch {
    /* private mode / quota */
  }
}

type ContractTableSortRow = Pick<
  HouseholdContractRow,
  | "id"
  | "displayName"
  | "status"
  | "cadence"
  | "lastAmount"
  | "monthlyEquivalent"
> & {
  nextRenewal?: string | null;
  evidenceBookings?: readonly { date: string; amount: number }[];
};

function rankIn<T extends string>(list: readonly T[], value: T): number {
  const index = list.indexOf(value);
  return index === -1 ? list.length : index;
}

function compareNullableAmount(
  aVal: number | null,
  bVal: number | null,
  dir: number,
  byName: () => number,
): number {
  if (aVal == null && bVal == null) return byName();
  if (aVal == null) return 1;
  if (bVal == null) return -1;
  const byAmount = aVal - bVal;
  if (byAmount !== 0) return dir * byAmount;
  return byName();
}

/** Missing dates stay at the end in both directions. */
function compareNullableIso(
  aVal: string | null,
  bVal: string | null,
  dir: number,
  byName: () => number,
): number {
  if (aVal == null && bVal == null) return byName();
  if (aVal == null) return 1;
  if (bVal == null) return -1;
  if (aVal === bVal) return byName();
  return dir * (aVal < bVal ? -1 : 1);
}

function compareName(
  a: ContractTableSortRow,
  b: ContractTableSortRow,
  formatLocale: string,
  untitledFallback: string,
): number {
  const byName = visibleContractName(
    a.displayName,
    untitledFallback,
  ).localeCompare(
    visibleContractName(b.displayName, untitledFallback),
    formatLocale,
    { sensitivity: "base" },
  );
  if (byName !== 0) return byName;
  return a.id.localeCompare(b.id);
}

function chargeSightRow(row: ContractTableSortRow): ContractNextDebitInput & {
  status: ContractStatus;
  evidenceBookings?: readonly { date: string; amount: number }[];
} {
  return {
    cadence: row.cadence,
    nextRenewal: row.nextRenewal ?? null,
    status: row.status as ContractStatus,
    evidenceBookings: row.evidenceBookings,
  };
}

export function compareHouseholdContractRows(
  a: ContractTableSortRow,
  b: ContractTableSortRow,
  sortKey: ContractTableSortKey,
  sortDesc: boolean,
  formatLocale: string,
  untitledFallback: string,
  todayIso = "",
): number {
  const dir = sortDesc ? -1 : 1;
  const byName = () => compareName(a, b, formatLocale, untitledFallback);

  switch (sortKey) {
    case "seen":
      return compareNullableAmount(
        contractSeenCount(a),
        contractSeenCount(b),
        dir,
        byName,
      );
    case "lastCharge":
      return compareNullableIso(
        contractLastDebitIso(a),
        contractLastDebitIso(b),
        dir,
        byName,
      );
    case "nextCharge":
      return compareNullableIso(
        contractChargeSight(chargeSightRow(a), todayIso).nextIso,
        contractChargeSight(chargeSightRow(b), todayIso).nextIso,
        dir,
        byName,
      );
    case "status": {
      const byStatus =
        rankIn(CONTRACT_STATUSES, a.status as ContractStatus) -
        rankIn(CONTRACT_STATUSES, b.status as ContractStatus);
      if (byStatus !== 0) return dir * byStatus;
      return byName();
    }
    case "cadence": {
      const byCadence =
        rankIn(CONTRACT_CADENCES, a.cadence as ContractCadence) -
        rankIn(CONTRACT_CADENCES, b.cadence as ContractCadence);
      if (byCadence !== 0) return dir * byCadence;
      return byName();
    }
    case "lastAmount":
      return compareNullableAmount(a.lastAmount, b.lastAmount, dir, byName);
    case "yearlyPayment":
      return compareNullableAmount(
        yearlyPaymentFromLastSeen({
          cadence: a.cadence,
          lastSeenBase: a.lastAmount,
          monthlyEquivalentBase: a.monthlyEquivalent,
        }),
        yearlyPaymentFromLastSeen({
          cadence: b.cadence,
          lastSeenBase: b.lastAmount,
          monthlyEquivalentBase: b.monthlyEquivalent,
        }),
        dir,
        byName,
      );
    default:
      return dir * byName();
  }
}

export function sortHouseholdContractRows<T extends ContractTableSortRow>(
  rows: readonly T[],
  sortKey: ContractTableSortKey,
  sortDesc: boolean,
  formatLocale: string,
  untitledFallback: string,
  todayIso = "",
): T[] {
  return [...rows].sort((a, b) =>
    compareHouseholdContractRows(
      a,
      b,
      sortKey,
      sortDesc,
      formatLocale,
      untitledFallback,
      todayIso,
    ),
  );
}

export type ContractCategoryGroup<T> = {
  /** Trimmed category slug; null when unset. */
  category: string | null;
  rows: T[];
};

function categoryKey(category: string | null | undefined): string {
  return category?.trim() ?? "";
}

/**
 * Title shown for a contract category on Verträge.
 * Built-in Schuldenrückzahlung wears the Konten sleeve name so the group
 * scans as Finanzierung (Schuldenrückzahlung). Other categories stay the
 * budget label. The edit sheet keeps the bare category name.
 */
export function contractCategoryTitle(
  category: string,
  categoryLabel: (category: string) => string,
  financingLabel: string,
): string {
  const loan = categoryIsLoanInstallment(category);
  const label = categoryLabel(loan ? LOAN_INSTALLMENT_CATEGORY : category);
  if (!loan) return label;
  const financing = financingLabel.trim();
  if (!financing || financing === label) return label;
  return `${financing} (${label})`;
}

/** Two or more named categories — blanks do not count. */
export function contractsHaveMultipleCategories(
  rows: readonly Pick<HouseholdContractRow, "category">[],
): boolean {
  const named = new Set<string>();
  for (const row of rows) {
    const key = categoryKey(row.category);
    if (key) named.add(key);
  }
  return named.size >= 2;
}

/**
 * Group already-sorted book rows by category. Uncategorized last.
 * Localized labels order the groups; row order inside a group is preserved.
 */
export function groupHouseholdContractRowsByCategory<
  T extends Pick<HouseholdContractRow, "category">,
>(
  rows: readonly T[],
  formatLocale: string,
  categoryLabel: (category: string) => string,
): ContractCategoryGroup<T>[] {
  const byKey = new Map<string, T[]>();
  for (const row of rows) {
    const key = categoryKey(row.category);
    const list = byKey.get(key);
    if (list) list.push(row);
    else byKey.set(key, [row]);
  }
  return [...byKey.entries()]
    .map(([key, groupRows]) => ({
      category: key === "" ? null : key,
      rows: groupRows,
    }))
    .sort((a, b) => {
      if (a.category == null && b.category == null) return 0;
      if (a.category == null) return 1;
      if (b.category == null) return -1;
      const byLabel = categoryLabel(a.category).localeCompare(
        categoryLabel(b.category),
        formatLocale,
        { sensitivity: "base" },
      );
      if (byLabel !== 0) return byLabel;
      return a.category.localeCompare(b.category);
    });
}

export type ContractYearlyPaymentSumRow = Pick<
  HouseholdContractRow,
  "cadence" | "lastAmount" | "monthlyEquivalent" | "currency"
>;

export type YearlyPaymentCurrencySum = {
  currency: string;
  total: number;
};

/**
 * Sum the displayed yearly-payment column in native currency.
 * Mixed currencies stay separate — do not add CHF + EUR.
 */
export function sumYearlyPaymentsByCurrency(
  rows: readonly ContractYearlyPaymentSumRow[],
): YearlyPaymentCurrencySum[] {
  const byCurrency = new Map<string, number>();
  for (const row of rows) {
    const yearly = yearlyPaymentFromLastSeen({
      cadence: row.cadence,
      lastSeenBase: row.lastAmount,
      monthlyEquivalentBase: row.monthlyEquivalent,
    });
    if (yearly == null) continue;
    const currency = row.currency.trim().toUpperCase() || "EUR";
    byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + yearly);
  }
  return [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, total]) => ({ currency, total }));
}

/** Monthly figure under the yearly-payment summary. One currency stays one line. */
export function monthlyFromYearlyPaymentSum(yearly: number): number {
  return yearly / 12;
}

export type ContractBookSplit<T> = {
  /** Active rows. Suggested and rejected stay in the inbox. */
  listed: T[];
  /** `status === "paused"` only, in input order. */
  paused: T[];
  /** `status === "ended"` only, in input order. */
  ended: T[];
};

/**
 * Main book first, then paused, then ended. Suggested and rejected stay
 * out of all three — they live in the inbox.
 */
export function splitContractBookRows<T extends { status: string }>(
  rows: readonly T[],
): ContractBookSplit<T> {
  const listed: T[] = [];
  const paused: T[] = [];
  const ended: T[] = [];
  for (const row of rows) {
    if (row.status === "suggested" || row.status === "rejected") continue;
    if (row.status === "paused") paused.push(row);
    else if (row.status === "ended") ended.push(row);
    else listed.push(row);
  }
  return { listed, paused, ended };
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDate(
  value: string,
): { y: number; m: number; d: number } | null {
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function toIsoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Add calendar months from the original day, clamping only the target month. */
function addCalendarMonths(iso: string, months: number): string | null {
  const parts = parseIsoDate(iso);
  if (!parts) return null;
  const index = parts.y * 12 + (parts.m - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  const d = Math.min(parts.d, daysInMonth(y, m));
  return toIsoDate(y, m, d);
}

function addCalendarDays(iso: string, days: number): string | null {
  const parts = parseIsoDate(iso);
  if (!parts) return null;
  const date = new Date(Date.UTC(parts.y, parts.m - 1, parts.d));
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
  );
}

function cadenceStep(cadence: ContractCadence): {
  add: (iso: string, steps: number) => string | null;
  maxSteps: number;
} | null {
  switch (cadence) {
    case "weekly":
      return {
        add: (iso, steps) => addCalendarDays(iso, steps * 7),
        maxSteps: 1040,
      };
    case "monthly":
      return {
        add: (iso, steps) => addCalendarMonths(iso, steps),
        maxSteps: 480,
      };
    case "quarterly":
      return {
        add: (iso, steps) => addCalendarMonths(iso, steps * 3),
        maxSteps: 160,
      };
    case "yearly":
      return {
        add: (iso, steps) => addCalendarMonths(iso, steps * 12),
        maxSteps: 40,
      };
    default:
      return null;
  }
}

export type ContractNextDebitInput = {
  cadence: ContractCadence;
  nextRenewal: string | null;
  evidenceBookings?: readonly { date: string; amount: number }[];
};

/**
 * Next debit on or after `todayIso`.
 * The newest linked booking is the anchor, stepped forward by cadence.
 * A past renewal is the anchor only when the row has no booking.
 * A future `nextRenewal` is Verlängerung and is never this Lastschrift date.
 * Irregular has no step.
 */
export function contractNextDebitIso(
  input: ContractNextDebitInput,
  todayIso: string,
): string | null {
  if (!parseIsoDate(todayIso)) return null;
  const renewalRaw = input.nextRenewal?.trim() ?? "";
  const renewal = parseIsoDate(renewalRaw) ? renewalRaw : null;
  const evidence =
    newestEvidenceBooking(input.evidenceBookings ?? [])?.date ?? null;
  const evidenceIso = evidence && parseIsoDate(evidence) ? evidence : null;
  const pastRenewal = renewal && renewal < todayIso ? renewal : null;
  const anchor = evidenceIso ?? pastRenewal;
  if (!anchor) return null;
  if (anchor >= todayIso) return anchor;
  const step = cadenceStep(input.cadence);
  if (!step) return null;
  for (let n = 1; n <= step.maxSteps; n++) {
    const next = step.add(anchor, n);
    if (!next || next <= anchor) return null;
    if (next >= todayIso) return next;
  }
  return null;
}

export type ContractChargeSight = {
  /** Linked bookings with a real day. */
  seen: number;
  /** Newest linked booking, if any. */
  lastIso: string | null;
  /**
   * Next charge on or after today. Paused and ended stay blank.
   * Irregular has no step.
   */
  nextIso: string | null;
  /** True when `nextIso` was stepped forward, not a booking already on the book. */
  nextEstimated: boolean;
};

/**
 * Seen / last / next for one contract row.
 * Next is the same step as the fixed-costs “next debit”, except a paused
 * or ended row does not predict another charge.
 */
export function contractChargeSight(
  row: ContractNextDebitInput & {
    status: ContractStatus;
    evidenceBookings?: readonly { date: string; amount: number }[];
  },
  todayIso: string,
): ContractChargeSight {
  const evidenceBookings = row.evidenceBookings ?? [];
  const lastIso = contractLastDebitIso({ evidenceBookings });
  const open = row.status !== "paused" && row.status !== "ended";
  const nextIso = open
    ? contractNextDebitIso(
        {
          cadence: row.cadence,
          nextRenewal: row.nextRenewal ?? null,
          evidenceBookings,
        },
        todayIso,
      )
    : null;
  return {
    seen: contractSeenCount({ evidenceBookings }),
    lastIso,
    nextIso,
    nextEstimated: nextIso != null && nextIso !== lastIso,
  };
}

/**
 * Phone subline without column headers: `3 · 8. Okt. → ≈ 8. Nov.`.
 * The same day is not repeated. `≈` marks a cadence step.
 */
export function contractChargeSightLabel(input: {
  seen: number;
  lastLabel: string | null;
  nextLabel: string | null;
  nextEstimated: boolean;
}): string | null {
  const last = input.lastLabel?.trim() ?? "";
  const next = input.nextLabel?.trim() ?? "";
  let dates: string | null = null;
  if (last && next && last !== next) {
    dates = input.nextEstimated ? `${last} → ≈ ${next}` : `${last} → ${next}`;
  } else if (last) {
    dates = last;
  } else if (next) {
    dates = input.nextEstimated ? `≈ ${next}` : next;
  }
  const parts: string[] = [];
  if (input.seen > 0) parts.push(String(input.seen));
  if (dates) parts.push(dates);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function earliestActiveContractDebit<
  T extends ContractNextDebitInput & {
    id: string;
    displayName: string;
    status: ContractStatus;
  },
>(
  rows: readonly T[],
  todayIso: string,
  formatLocale: string,
  untitledFallback: string,
): { id: string; name: string; date: string } | null {
  let best: { id: string; name: string; date: string } | null = null;
  for (const row of rows) {
    if (row.status !== "active") continue;
    const date = contractNextDebitIso(row, todayIso);
    if (!date) continue;
    const name = visibleContractName(row.displayName, untitledFallback);
    if (!best) {
      best = { id: row.id, name, date };
      continue;
    }
    if (date < best.date) {
      best = { id: row.id, name, date };
      continue;
    }
    if (date !== best.date) continue;
    const byName = name.localeCompare(best.name, formatLocale, {
      sensitivity: "base",
    });
    if (byName < 0 || (byName === 0 && row.id.localeCompare(best.id) < 0)) {
      best = { id: row.id, name, date };
    }
  }
  return best;
}

/** List subline. Paused and ended drop the date: `Abos · pausiert`. */
export function contractListSubtitle(input: {
  status: ContractStatus;
  categoryLabel: string | null;
  /** Formatted last debit from linked bookings (active rows). */
  debitDateLabel: string | null;
  pausedLabel: string;
  endedLabel: string;
}): string | null {
  const parts: string[] = [];
  const category = input.categoryLabel?.trim() ?? "";
  if (category) parts.push(category);
  if (input.status === "paused" || input.status === "ended") {
    const marker =
      input.status === "paused" ? input.pausedLabel : input.endedLabel;
    const label = marker.trim();
    if (label) parts.push(label);
  } else {
    const date = input.debitDateLabel?.trim() ?? "";
    if (date) parts.push(date);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Active monthly equivalents, per currency. Paused and ended stay out
 * (`monthlyCommittedFromLastSeen`).
 */
export function sumActiveMonthlyByCurrency(
  rows: readonly (ContractYearlyPaymentSumRow & { status: ContractStatus })[],
): YearlyPaymentCurrencySum[] {
  const byCurrency = new Map<string, number>();
  for (const row of rows) {
    const monthly = monthlyCommittedFromLastSeen({
      status: row.status,
      cadence: row.cadence,
      lastSeenBase: row.lastAmount,
      monthlyEquivalentBase: row.monthlyEquivalent,
    });
    if (monthly == null) continue;
    const currency = row.currency.trim().toUpperCase() || "EUR";
    byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + monthly);
  }
  return [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, total]) => ({ currency, total }));
}
