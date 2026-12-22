import { amountInBaseCurrency } from "@/lib/captain/fx/fx-shared";
import type {
  ReceivableAccountView,
  ReceivableClosedReason,
  ReceivableEventKind,
  ReceivableEventView,
  ReceivableLayout,
  ReceivableLifecycle,
  ReceivablePlanKind,
  ReceivableScheduleWhisper,
} from "@/lib/captain/receivables/receivable-types-shared";

export type ReceivableEventAmount = {
  kind: string;
  amount: number;
};

const PRINCIPAL_OUT = new Set(["repayment", "forgiveness", "write_off"]);

export function receivableOpenBalance(
  events: readonly ReceivableEventAmount[],
): number {
  let open = 0;
  for (const event of events) {
    const amount = event.amount;
    if (!Number.isFinite(amount)) continue;
    if (event.kind === "payout") open += amount;
    else if (PRINCIPAL_OUT.has(event.kind)) open -= amount;
    else if (event.kind === "adjustment") open += amount;
  }
  return Math.max(0, open);
}

export function sumReceivableKind(
  events: readonly ReceivableEventAmount[],
  kind: ReceivableEventKind,
): number {
  let sum = 0;
  for (const event of events) {
    if (event.kind !== kind) continue;
    if (!Number.isFinite(event.amount)) continue;
    sum += event.amount;
  }
  return sum;
}

export function receivableLifecycle(input: {
  closedReason: string | null;
  openBalance: number;
  principalReceived: number;
}): ReceivableLifecycle {
  if (input.closedReason === "forgiven") return "forgiven";
  if (input.closedReason === "written_off") return "written_off";
  if (input.closedReason === "repaid" || input.openBalance <= 0) {
    return "repaid";
  }
  if (input.principalReceived > 0) return "partly_repaid";
  return "open";
}

/**
 * Undo a mark. Repayments stay. A repaid loan is not a mark and stays closed.
 * Returns null when the book was not written off or forgiven.
 */
export function receivableReopenPlan(input: {
  closedReason: string | null;
  events: readonly ReceivableEventAmount[];
}): { dropKind: "write_off" | "forgiveness"; openBalance: number } | null {
  if (
    input.closedReason !== "written_off" &&
    input.closedReason !== "forgiven"
  ) {
    return null;
  }
  const dropKind =
    input.closedReason === "written_off" ? "write_off" : "forgiveness";
  return {
    dropKind,
    openBalance: receivableOpenBalance(
      input.events.filter((event) => event.kind !== dropKind),
    ),
  };
}

/** Open for the Free cap. Closed rows, including a zero balance, do not count. */
export function receivableCountsAsOpen(input: {
  closedReason: string | null;
  openBalance: number;
}): boolean {
  if (input.closedReason) return false;
  return input.openBalance > 0;
}

export function receivablePaidShare(
  paidOut: number,
  principalReceived: number,
): number {
  if (!(paidOut > 0) || !Number.isFinite(principalReceived)) return 0;
  const share = principalReceived / paidOut;
  if (!Number.isFinite(share) || share <= 0) return 0;
  if (share >= 1) return 1;
  return share;
}

/** Option A cards, Option B rows once there are more than four. */
export function receivableLayout(count: number): ReceivableLayout {
  return count > 4 ? "rows" : "cards";
}

/**
 * Principal cannot exceed the open balance.
 * Surplus is interest income only when the captain asks for that booking.
 */
export function splitReceivablePayment(input: {
  amount: number;
  openBalance: number;
  surplusAsInterest: boolean;
}): { repayment: number; interest: number } {
  const amount = Number.isFinite(input.amount) ? Math.max(0, input.amount) : 0;
  const open = Number.isFinite(input.openBalance)
    ? Math.max(0, input.openBalance)
    : 0;
  if (amount <= open) return { repayment: amount, interest: 0 };
  if (input.surplusAsInterest) {
    return { repayment: open, interest: amount - open };
  }
  return { repayment: open, interest: 0 };
}

function parseIsoUtc(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

function daysUntil(today: string, due: string): number | null {
  const from = parseIsoUtc(today);
  const to = parseIsoUtc(due);
  if (from == null || to == null) return null;
  return Math.round((to - from) / 86_400_000);
}

function addMonths(iso: string, months: number): string | null {
  const time = parseIsoUtc(iso);
  if (time == null) return null;
  const date = new Date(time);
  const day = date.getUTCDate();
  const next = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
  );
  const last = new Date(
    Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
  ).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next.toISOString().slice(0, 10);
}

export function receivableScheduleWhisper(input: {
  planKind: ReceivablePlanKind;
  firstDue: string | null;
  dueDate: string | null;
  closedReason: string | null;
  today: string;
}): ReceivableScheduleWhisper | null {
  if (input.closedReason) return null;
  if (input.planKind === "open") return "running";
  if (input.planKind === "one_off") {
    if (!input.dueDate) return "running";
    const delta = daysUntil(input.today, input.dueDate);
    if (delta == null) return null;
    if (delta < 0) return "overdue";
    if (delta <= 14) return "due_soon";
    return "running";
  }
  if (!input.firstDue) return "running";
  let lastPast: string | null = null;
  for (let step = 0; step < 600; step += 1) {
    const due = step === 0 ? input.firstDue : addMonths(input.firstDue, step);
    if (!due) return null;
    const delta = daysUntil(input.today, due);
    if (delta == null) return null;
    if (delta < 0) {
      lastPast = due;
      continue;
    }
    if (lastPast) {
      const late = daysUntil(input.today, lastPast);
      if (late != null && -late > 14) return "overdue";
      if (late != null && -late >= 1 && delta > 14) return "due_soon";
    }
    if (delta <= 14) return "due_soon";
    return "running";
  }
  return "running";
}

/** Next instalment for the card footer. Display only. */
export function receivableScheduleFacts(input: {
  planKind: ReceivablePlanKind;
  instalment: number | null;
  firstDue: string | null;
  dueDate: string | null;
  openBalance: number;
  closedReason: string | null;
  today: string;
}): {
  whisper: ReceivableScheduleWhisper | null;
  dueDate: string | null;
  daysLate: number;
  amount: number | null;
} {
  const whisper = receivableScheduleWhisper(input);
  if (input.closedReason || !(input.openBalance > 0)) {
    return { whisper, dueDate: null, daysLate: 0, amount: null };
  }
  if (input.planKind === "one_off") {
    const due = input.dueDate;
    const delta = due ? daysUntil(input.today, due) : null;
    const daysLate = delta != null && delta < 0 ? -delta : 0;
    return {
      whisper,
      dueDate: due,
      daysLate,
      amount: input.openBalance,
    };
  }
  if (input.planKind !== "monthly" || !input.firstDue) {
    return { whisper, dueDate: null, daysLate: 0, amount: null };
  }
  let lastPast: string | null = null;
  let next: string | null = null;
  for (let step = 0; step < 600; step += 1) {
    const due = step === 0 ? input.firstDue : addMonths(input.firstDue, step);
    if (!due) break;
    const delta = daysUntil(input.today, due);
    if (delta == null) break;
    if (delta < 0) {
      lastPast = due;
      continue;
    }
    next = due;
    break;
  }
  const lateDelta = lastPast ? daysUntil(input.today, lastPast) : null;
  const daysLate = lateDelta != null && lateDelta < 0 ? -lateDelta : 0;
  const raw =
    input.instalment != null && input.instalment > 0
      ? input.instalment
      : input.openBalance;
  const amount = Math.min(raw, input.openBalance);
  return {
    whisper,
    dueDate: daysLate > 0 ? lastPast : next,
    daysLate,
    amount: amount > 0 ? amount : null,
  };
}

export function receivableOpenInBase(input: {
  openBalance: number;
  currency: string;
  baseCurrency: string;
  rates: ReadonlyMap<string, number>;
}): number | null {
  return amountInBaseCurrency(
    input.openBalance,
    input.currency,
    input.baseCurrency,
    input.rates,
  );
}

export type ReceivableBookTerms = {
  planKind: string;
  instalment: number | null;
  firstDue: string | null;
  dueDate: string | null;
  interestRatePa: number | null;
  closedReason: string | null;
  closedAt: string | null;
};

export function buildReceivableAccountView(input: {
  terms: ReceivableBookTerms | null;
  events: readonly ReceivableEventView[];
  currency: string;
  baseCurrency: string;
  rates: ReadonlyMap<string, number>;
  today: string;
}): ReceivableAccountView {
  const planKind = normalizePlanKind(input.terms?.planKind);
  const closedReason = normalizeClosedReason(input.terms?.closedReason);
  const amounts = input.events.map((event) => ({
    kind: event.kind,
    amount: event.amount,
  }));
  const paidOut = sumReceivableKind(amounts, "payout");
  const principalReceived = sumReceivableKind(amounts, "repayment");
  const openBalance = receivableOpenBalance(amounts);
  const openBalanceBase = receivableOpenInBase({
    openBalance,
    currency: input.currency,
    baseCurrency: input.baseCurrency,
    rates: input.rates,
  });
  return {
    planKind,
    instalment: input.terms?.instalment ?? null,
    firstDue: input.terms?.firstDue ?? null,
    dueDate: input.terms?.dueDate ?? null,
    interestRatePa: input.terms?.interestRatePa ?? null,
    closedReason,
    closedAt: input.terms?.closedAt ?? null,
    paidOut,
    principalReceived,
    interestReceived: sumReceivableKind(amounts, "interest"),
    forgiven: sumReceivableKind(amounts, "forgiveness"),
    writtenOff: sumReceivableKind(amounts, "write_off"),
    openBalance,
    openBalanceBase,
    fxMissing: openBalanceBase == null,
    lifecycle: receivableLifecycle({
      closedReason,
      openBalance,
      principalReceived,
    }),
    schedule: receivableScheduleWhisper({
      planKind,
      firstDue: input.terms?.firstDue ?? null,
      dueDate: input.terms?.dueDate ?? null,
      closedReason,
      today: input.today,
    }),
    paidShare: receivablePaidShare(paidOut, principalReceived),
    events: [...input.events].sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
    ),
  };
}

function normalizePlanKind(
  value: string | null | undefined,
): ReceivablePlanKind {
  if (value === "one_off" || value === "monthly" || value === "open") {
    return value;
  }
  return "open";
}

function normalizeClosedReason(
  value: string | null | undefined,
): ReceivableClosedReason | null {
  if (value === "repaid" || value === "forgiven" || value === "written_off") {
    return value;
  }
  return null;
}

export type ReceivableAllocationSlice = {
  key: string;
  value: number;
  pct: number;
  label: string;
  fill: string;
};

/** Warm stone, distinct from Sachwerte. Gold stays on the paid-share arc. */
export const RECEIVABLE_ALLOCATION_FILL = "#a8a29e";

export function withReceivableAllocationSlice<
  T extends ReceivableAllocationSlice,
>(
  slices: T[],
  receivableNet: number,
  totalWealth: number,
  label: string,
  fill: string = RECEIVABLE_ALLOCATION_FILL,
): T[] {
  if (!(receivableNet > 0) || !(totalWealth > 0)) return slices;
  const remapped = slices.map((slice) => ({
    ...slice,
    pct: (slice.value / totalWealth) * 100,
  }));
  remapped.push({
    ...(slices[0] ?? {
      key: "receivables",
      label,
      value: receivableNet,
      pct: 0,
      fill,
    }),
    key: "receivables",
    label,
    value: receivableNet,
    pct: (receivableNet / totalWealth) * 100,
    fill,
  } as T);
  return remapped.sort((a, b) => b.value - a.value);
}
