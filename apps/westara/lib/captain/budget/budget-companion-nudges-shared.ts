/**
 * Deterministic budget companion nudges (notice drafts). No LLM.
 */

import {
  buildCfoPack,
  type CfoPackActual,
  cfoPackIsViewingCurrentPeriod,
  cfoPackTodayIso,
  shiftIsoDate,
} from "@/lib/captain/ai/cfo-pack-shared";
import {
  BUDGET_PACE_LEAD_SHARE,
  BUDGET_PACE_MIN_ACTUAL,
  BUDGET_PACE_MIN_ELAPSED_SHARE,
  BUDGET_PACE_MIN_PLANNED,
  NEW_RECURRING_MIN_QUARTER_EUROS,
  STALE_BOOKING_MAX_AGE_DAYS,
  UNCATEGORIZED_BACKLOG_MIN_COUNT,
} from "@/lib/captain/ai/companion-deterministic-constants-shared";
import { budgetSpendImportHref } from "@/lib/captain/budget/budget-bank-import-shared";
import { BUDGET_TRANSACTIONS_INBOX_ID } from "@/lib/captain/budget/budget-category-summary-shared";
import {
  BUDGET_SPEND_MONTH_ALL,
  budgetSpendHref,
  budgetSpendInboxSearchHref,
} from "@/lib/captain/budget/budget-period-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import {
  NOTICE_PRIORITY,
  type NoticeDraft,
} from "@/lib/captain/notices/notices-shared";

export type CompanionNudgeSurface = "budget" | "spend" | "contracts";

export type BudgetCompanionNudgeInput = {
  surface: CompanionNudgeSurface;
  scopeKey: string;
  asOf: string;
  today: Date;
  /** Viewed calendar year (defaults from `asOf` when omitted). */
  viewYear?: number;
  /** Viewed month; omit or null for year-all / spend-all. */
  viewMonth?: number | null;
  personQuery?: string | null;
  budgetRows?: readonly BudgetEntryRow[];
  /** Inbox lines for uncategorized / stale checks (recent window). */
  transactions?: readonly {
    date: string;
    category: string | null;
    flow: string;
  }[];
  /** ~180d lookback, summarized on the server (see summarizeBudgetCompanionAudit). */
  audit?: BudgetCompanionAudit | null;
};

function nudgeDraft(
  partial: Omit<NoticeDraft, "urgent" | "icon" | "placement"> & {
    href?: string;
    nudgeCount?: number;
    nudgeDays?: number;
    nudgeSpentPct?: number;
    nudgeElapsedPct?: number;
    nudgePayee?: string;
  },
): NoticeDraft {
  const {
    href,
    nudgeCount,
    nudgeDays,
    nudgeSpentPct,
    nudgeElapsedPct,
    nudgePayee,
    ...rest
  } = partial;
  return {
    ...rest,
    urgent: false,
    icon: "info",
    placement: "inline",
    href,
    nudgeCount,
    nudgeDays,
    nudgeSpentPct,
    nudgeElapsedPct,
    nudgePayee,
  };
}

function monthElapsedShare(input: BudgetCompanionNudgeInput): number | null {
  const year = nudgeViewYear(input);
  const month = nudgeViewMonth(input);
  if (month == null) return null;
  if (!cfoPackIsViewingCurrentPeriod(year, month, input.today)) {
    return null;
  }
  const todayIso = cfoPackTodayIso(input.today);
  const daysInMonth = new Date(year, month, 0).getDate();
  const day = Number(todayIso.slice(8, 10));
  return day / daysInMonth;
}

function nudgeViewYear(input: BudgetCompanionNudgeInput): number {
  return input.viewYear ?? Number(input.asOf.slice(0, 4));
}

function nudgeViewMonth(input: BudgetCompanionNudgeInput): number | null {
  if (input.viewMonth !== undefined) return input.viewMonth;
  return Number(input.asOf.slice(5, 7));
}

function budgetPaceDraft(input: BudgetCompanionNudgeInput): NoticeDraft | null {
  if (
    !cfoPackIsViewingCurrentPeriod(
      nudgeViewYear(input),
      nudgeViewMonth(input),
      input.today,
    )
  ) {
    return null;
  }
  if (!input.budgetRows?.length) return null;
  const year = Number(input.asOf.slice(0, 4));
  const month = Number(input.asOf.slice(5, 7));
  const monthRows = input.budgetRows.filter(
    (row) => row.year === year && row.month === month,
  );
  if (monthRows.length === 0) return null;

  let planned = 0;
  let actual = 0;
  for (const row of monthRows) {
    if (row.flow !== "expense") continue;
    if (row.entryKind === "fixed" || row.recurrence) continue;
    planned += row.planned;
    actual += row.actual;
  }
  if (planned < BUDGET_PACE_MIN_PLANNED || actual < BUDGET_PACE_MIN_ACTUAL) {
    return null;
  }
  const elapsed = monthElapsedShare(input);
  if (elapsed == null || elapsed < BUDGET_PACE_MIN_ELAPSED_SHARE) {
    return null;
  }
  const spentShare = actual / planned;
  if (spentShare <= elapsed + BUDGET_PACE_LEAD_SHARE) return null;

  const periodKey = `${year}-${String(month).padStart(2, "0")}`;
  return nudgeDraft({
    id: `nudge.budgetPace.${input.scopeKey}.${periodKey}`,
    kind: "hint",
    priority: NOTICE_PRIORITY.companionBudgetPace,
    copyKey: "budgetPace",
    raisedAt: 0,
    href: budgetSpendHref(year, month, null, "expense", input.personQuery),
    nudgeSpentPct: Math.round(spentShare * 100),
    nudgeElapsedPct: Math.round(elapsed * 100),
  });
}

function uncategorizedDraft(
  input: BudgetCompanionNudgeInput,
): NoticeDraft | null {
  const rows = input.transactions ?? [];
  if (rows.length === 0) return null;
  let count = 0;
  for (const row of rows) {
    if (row.flow !== "expense") continue;
    const category = row.category?.trim();
    if (!category || category === "Other") count += 1;
  }
  if (count < UNCATEGORIZED_BACKLOG_MIN_COUNT) return null;
  const year = Number(input.asOf.slice(0, 4));
  const month = Number(input.asOf.slice(5, 7));
  return nudgeDraft({
    id: `nudge.uncategorized.${input.scopeKey}`,
    kind: "hint",
    priority: NOTICE_PRIORITY.companionUncategorized,
    copyKey: "uncategorizedBacklog",
    raisedAt: 0,
    href: budgetSpendHref(year, month, "Other", "expense", input.personQuery),
    nudgeCount: count,
  });
}

function staleBookingsDraft(
  input: BudgetCompanionNudgeInput,
): NoticeDraft | null {
  if (
    !cfoPackIsViewingCurrentPeriod(
      nudgeViewYear(input),
      nudgeViewMonth(input),
      input.today,
    )
  ) {
    return null;
  }
  // The lookback's newest booking wins; without one, the viewed lines.
  let newest = input.audit?.newestDate ?? "";
  if (!newest) {
    for (const row of input.transactions ?? []) {
      if (row.date > newest) newest = row.date;
    }
  }
  if (!newest) return null;
  const todayIso = cfoPackTodayIso(input.today);
  const todayMs = Date.parse(todayIso);
  const newestMs = Date.parse(newest);
  if (!Number.isFinite(todayMs) || !Number.isFinite(newestMs)) return null;
  const ageDays = Math.floor((todayMs - newestMs) / 86_400_000);
  if (ageDays < STALE_BOOKING_MAX_AGE_DAYS) return null;

  const year = Number(input.asOf.slice(0, 4));
  const month = Number(input.asOf.slice(5, 7));
  return nudgeDraft({
    id: `nudge.staleBookings.${input.scopeKey}`,
    kind: "hint",
    priority: NOTICE_PRIORITY.companionStale,
    copyKey: "staleBookings",
    raisedAt: 0,
    href: budgetSpendImportHref({ year, month }),
    nudgeDays: ageDays,
  });
}

function newRecurringDraft(
  input: BudgetCompanionNudgeInput,
): NoticeDraft | null {
  const top = input.audit?.newRecurring;
  if (!top || top.amount < NEW_RECURRING_MIN_QUARTER_EUROS) return null;
  // The hint sits on Verträge: its link lands on the payee's bookings (the
  // whole year, so the quarter's repeats are all there) to judge if it is a
  // contract, not on the page summary above them.
  const year = Number(input.asOf.slice(0, 4));
  const href = `${budgetSpendInboxSearchHref(
    year,
    BUDGET_SPEND_MONTH_ALL,
    top.payee,
    input.personQuery,
  )}#${BUDGET_TRANSACTIONS_INBOX_ID}`;
  const quarterKey = input.asOf.slice(0, 7);
  return nudgeDraft({
    id: `nudge.newRecurring.${input.scopeKey}.${quarterKey}`,
    kind: "hint",
    priority: NOTICE_PRIORITY.companionNewRecurring,
    copyKey: "newRecurring",
    raisedAt: 0,
    href,
    nudgePayee: top.payee,
  });
}

/**
 * What the companion hints need from ~180 days of bookings: the newest date
 * (stale-bookings hint) and the top new recurring payee (Verträge hint).
 * Built on the server so the page does not ship every booking. `asOf` must be
 * the asOf the hints are built with.
 */
export type BudgetCompanionAudit = {
  newestDate: string | null;
  newRecurring: { payee: string; amount: number } | null;
};

export function summarizeBudgetCompanionAudit(
  actuals: readonly CfoPackActual[],
  asOf: string,
): BudgetCompanionAudit {
  if (actuals.length === 0) return { newestDate: null, newRecurring: null };
  let newest = "";
  for (const row of actuals) {
    if (row.date > newest) newest = row.date;
  }
  const top = buildCfoPack({ asOf, cashOnHand: 0, actuals }).newRecurring[0];
  return {
    newestDate: newest || null,
    newRecurring: top ? { payee: top.payee, amount: top.amount } : null,
  };
}

/** Bookings in the last 90 days for inbox-style nudges. */
export function filterTransactionsLast90d<T extends { date: string }>(
  rows: readonly T[],
  asOf: string,
): T[] {
  const from = shiftIsoDate(asOf, -89);
  return rows.filter((row) => row.date >= from && row.date <= asOf);
}

export function buildBudgetCompanionNudgeDrafts(
  input: BudgetCompanionNudgeInput,
): NoticeDraft[] {
  const drafts: NoticeDraft[] = [];
  if (input.surface === "budget") {
    const pace = budgetPaceDraft(input);
    if (pace) drafts.push(pace);
  }
  if (input.surface === "spend") {
    const uncategorized = uncategorizedDraft(input);
    if (uncategorized) drafts.push(uncategorized);
    const stale = staleBookingsDraft(input);
    if (stale) drafts.push(stale);
  }
  if (input.surface === "contracts") {
    const recurring = newRecurringDraft(input);
    if (recurring) drafts.push(recurring);
  }
  return drafts;
}
