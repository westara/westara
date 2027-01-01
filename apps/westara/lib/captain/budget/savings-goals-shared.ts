/**
 * Savings-goal progress. Client-safe: no DB.
 * A goal is a name, a home-currency target, an optional date, an optional
 * kind, and 1+ Sparkonten. Progress is the sum of those balances.
 * The balance is not split across goals. Kind is stored and not drawn.
 */

import { accountHubLedgerViewHref } from "@/lib/captain/accounts/account-hub-actions-shared";
import { savingsPotNameMatch } from "@/lib/captain/budget/savings-shared";

export const FREE_SAVINGS_GOALS = 1;
export const PAID_SAVINGS_GOALS = 20;

const POT_TYPES = new Set(["bank_cash", "bank_portfolio"]);

export type SavingsGoalStatus = "on_track" | "reached" | "date_passed";

export const SAVINGS_GOAL_KINDS = [
  "holiday",
  "home",
  "reserve",
  "purchase",
] as const;

export type SavingsGoalKind = (typeof SAVINGS_GOAL_KINDS)[number];

export function savingsGoalKind(
  value: string | null | undefined,
): SavingsGoalKind | null {
  if (value == null) return null;
  return (SAVINGS_GOAL_KINDS as readonly string[]).includes(value)
    ? (value as SavingsGoalKind)
    : null;
}

export type SavingsGoalCard = {
  id: string;
  name: string;
  /** Absent on older fixtures. Null draws no mark. */
  kind?: SavingsGoalKind | null;
  target: number;
  currency: string;
  targetDate: string | null;
  /**
   * Where the balance should be today, from 1 to 99.
   * Null hides the date tick. Absent on older fixtures.
   */
  pacePercent?: number | null;
  current: number;
  percent: number;
  status: SavingsGoalStatus;
  perMonth: number | null;
  lump: number | null;
  accountIds: string[];
  accountLabels: string[];
  /**
   * Linked pots in link order. One pot is a name that opens the account.
   * Several pots include each balance. Absent on older fixtures.
   */
  pots?: SavingsGoalPotLine[];
  /** Other goals counting the same money. */
  sharing: SavingsGoalSharing | null;
  balanceIncomplete: boolean;
};

export type SavingsGoalSharing = {
  count: number;
  /** Name of the first other goal, shown when it is the only one. */
  goal: string;
  whole: boolean;
};

export type SavingsGoalPotLine = {
  id: string;
  name: string;
  /** Home-currency balance. Null when the goal cannot use this pot's value. */
  balance: number | null;
  /** Ledger for this pot. Null when the account row is gone. */
  href: string | null;
};

export type SavingsGoalPotSource = {
  id: string;
  accountType: string;
  totalValue: number;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
};

export type SavingsGoalPotOption = {
  id: string;
  name: string;
  /** Home-currency balance. Null when it is not known. */
  balance: number | null;
};

export type SavingsGoalProgress = {
  /** 0–100. Capped. Stays under 100 until the balance meets the target. */
  percent: number;
  status: SavingsGoalStatus;
  /** Whole euros, rounded up. Null without a full month left, or when settled. */
  perMonth: number | null;
  /** Whole euros still to go when the date is inside the current month. */
  lump: number | null;
  monthsLeft: number | null;
};

export type SavingsGoalPotInput = {
  accountType?: string | null;
  name?: string | null;
  productKind?: string | null;
  savingsAccount?: boolean | null;
  isActive?: boolean | null;
};

/**
 * One line of pots for a goal card.
 * Balances stay off when the goal currency is not the home currency.
 */
export function savingsGoalPotLines(input: {
  links: readonly { accountId: string; name: string }[];
  accountsById: ReadonlyMap<string, SavingsGoalPotSource>;
  includeBalance: boolean;
}): SavingsGoalPotLine[] {
  const lines: SavingsGoalPotLine[] = [];
  for (const link of input.links) {
    const name = link.name.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const account = input.accountsById.get(link.accountId);
    const value = account == null ? null : Number(account.totalValue);
    const balance =
      input.includeBalance && value != null && Number.isFinite(value)
        ? Math.round(value * 100) / 100
        : null;
    lines.push({
      id: link.accountId,
      name,
      balance,
      href: account
        ? accountHubLedgerViewHref({
            id: account.id,
            accountType: account.accountType,
            hasEtoroConnect: account.hasEtoroConnect,
            hasWealthapiConnect: account.hasWealthapiConnect,
            hasIbkrConnect: account.hasIbkrConnect,
          })
        : null,
    });
  }
  return lines;
}

/** Free is 1. Trial, Solo, Family, and Sovereign are 20. */
export function savingsGoalLimit(input: {
  planId: string;
  billingMode?: string | null;
}): number {
  if (input.planId === "saas_free" && input.billingMode !== "trial") {
    return FREE_SAVINGS_GOALS;
  }
  return PAID_SAVINGS_GOALS;
}

export function savingsGoalLimitReason(limit: number): "upgrade" | "cap" {
  return limit <= FREE_SAVINGS_GOALS ? "upgrade" : "cap";
}

/**
 * Every cash account can carry a goal: the savings mark belongs to the savings
 * rate, not here. A depot only when the captain flagged it or its name reads
 * as a savings pot.
 */
export function isSavingsGoalPot(account: SavingsGoalPotInput): boolean {
  if (account.isActive === false) return false;
  const type = account.accountType ?? "";
  if (!POT_TYPES.has(type)) return false;
  if (type === "bank_cash") return true;
  if (account.savingsAccount === false) return false;
  if (account.savingsAccount === true) return true;
  return savingsPotNameMatch(account);
}

export function isoDateInTimeZone(now: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone.trim() || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    const day = parts.find((part) => part.type === "day")?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Invalid time zone falls through to UTC.
  }
  return now.toISOString().slice(0, 10);
}

export function dateParts(
  iso: string,
): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Linear share of the span from the day the goal was created to the target.
 * 0 before that day, 100 on or after the target. Null when the span is empty.
 */
export function savingsGoalPacePercent(input: {
  today: string;
  startedOn: string;
  targetDate: string;
}): number | null {
  const today = dateParts(input.today);
  const start = dateParts(input.startedOn);
  const target = dateParts(input.targetDate);
  if (!today || !start || !target) return null;
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const targetUtc = Date.UTC(target.year, target.month - 1, target.day);
  const span = targetUtc - startUtc;
  if (span <= 0) return null;
  if (todayUtc <= startUtc) return 0;
  if (todayUtc >= targetUtc) return 100;
  return Math.round(((todayUtc - startUtc) / span) * 100);
}

/** Tick on an open ring. Hidden at the start, at the end, and once settled. */
export function savingsGoalPaceTick(input: {
  today: string;
  startedOn: string;
  targetDate: string | null;
  status: SavingsGoalStatus;
}): number | null {
  if (input.status !== "on_track" || !input.targetDate) return null;
  const pace = savingsGoalPacePercent({
    today: input.today,
    startedOn: input.startedOn,
    targetDate: input.targetDate,
  });
  if (pace == null || pace <= 0 || pace >= 100) return null;
  return pace;
}

/** Whole calendar months from today until the target day. Negative when past. */
export function wholeMonthsLeft(today: string, target: string): number | null {
  const from = dateParts(today);
  const to = dateParts(target);
  if (!from || !to) return null;
  let months = (to.year - from.year) * 12 + (to.month - from.month);
  if (to.day < from.day) months -= 1;
  return months;
}

function cents(value: number): number {
  return Math.round(value * 100);
}

/**
 * 6.000 € target, 3.900 € now, six whole months → 65 % and 350 € a month.
 * Reached wins over a past date. A past date never yields a negative month.
 */
export function savingsGoalProgress(input: {
  current: number;
  target: number;
  today: string;
  targetDate: string | null;
}): SavingsGoalProgress {
  const targetCents = cents(input.target);
  const currentCents = Number.isFinite(input.current)
    ? cents(input.current)
    : 0;
  const reached = targetCents > 0 && currentCents >= targetCents;
  const date = input.targetDate?.slice(0, 10) ?? "";
  const past = Boolean(date) && date < input.today.slice(0, 10);
  const status: SavingsGoalStatus = reached
    ? "reached"
    : past
      ? "date_passed"
      : "on_track";
  let percent = 0;
  if (targetCents > 0) {
    percent = reached
      ? 100
      : Math.min(99, Math.round((currentCents / targetCents) * 100));
  }
  if (status !== "on_track" || !date) {
    return { percent, status, perMonth: null, lump: null, monthsLeft: null };
  }
  const monthsLeft = wholeMonthsLeft(input.today, date);
  const gap = Math.max(0, targetCents - currentCents);
  if (monthsLeft == null || monthsLeft < 1) {
    return {
      percent,
      status,
      perMonth: null,
      lump: gap > 0 ? Math.ceil(gap / 100) : null,
      monthsLeft: monthsLeft != null && monthsLeft < 0 ? 0 : monthsLeft,
    };
  }
  return {
    percent,
    status,
    perMonth: Math.ceil(gap / monthsLeft / 100),
    lump: null,
    monthsLeft,
  };
}

/**
 * All shows a goal when any linked account is in the household filter.
 * A person filter hides a goal that only uses someone else's accounts.
 * A goal with no accounts left stays on All so it can be fixed.
 */
export function goalMatchesPersonFilter(input: {
  accountOwnerIds: readonly string[];
  filterUserIds: readonly string[];
  filterKind: "me" | "person" | "all";
}): boolean {
  const owners = input.accountOwnerIds.filter(Boolean);
  if (owners.length === 0) return input.filterKind === "all";
  return owners.some((id) => input.filterUserIds.includes(id));
}

export type BridgeSavingsGoalGlance = {
  id: string;
  name: string;
  percent: number;
  status: SavingsGoalStatus;
  current: number;
  target: number;
  currency: string;
  balanceIncomplete: boolean;
  /** Another goal exists. The row still opens the full list. */
  more: boolean;
};

type BridgeSavingsGoalCandidate = {
  id: string;
  name: string;
  percent: number;
  status: SavingsGoalStatus;
  current: number;
  target: number;
  currency: string;
  targetDate: string | null;
  balanceIncomplete: boolean;
};

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name);
}

/**
 * Morning order. Nearest open date first, then an open goal with no date,
 * then the closest missed date, then a reached goal.
 */
export function rankBridgeSavingsGoals<T extends BridgeSavingsGoalCandidate>(
  goals: readonly T[],
): T[] {
  if (goals.length === 0) return [];
  const openDated = goals
    .filter((goal) => goal.status === "on_track" && goal.targetDate)
    .slice()
    .sort(
      (a, b) =>
        (a.targetDate ?? "").localeCompare(b.targetDate ?? "") || byName(a, b),
    );
  const openUndated = goals
    .filter((goal) => goal.status === "on_track" && !goal.targetDate)
    .slice()
    .sort((a, b) => a.percent - b.percent || byName(a, b));
  const missed = goals
    .filter((goal) => goal.status === "date_passed")
    .slice()
    .sort(
      (a, b) =>
        (b.targetDate ?? "").localeCompare(a.targetDate ?? "") || byName(a, b),
    );
  const reached = goals
    .filter((goal) => goal.status === "reached")
    .slice()
    .sort(byName);
  return [...openDated, ...openUndated, ...missed, ...reached];
}

/** First ranked goal. `more` is set when another goal exists. */
export function pickBridgeSavingsGoal(
  goals: readonly BridgeSavingsGoalCandidate[],
): BridgeSavingsGoalGlance | null {
  const chosen = rankBridgeSavingsGoals(goals)[0];
  if (!chosen) return null;
  return {
    id: chosen.id,
    name: chosen.name,
    percent: chosen.percent,
    status: chosen.status,
    current: chosen.current,
    target: chosen.target,
    currency: chosen.currency,
    balanceIncomplete: chosen.balanceIncomplete,
    more: goals.length > 1,
  };
}

/**
 * Other goals that use the same accounts, or null when there are none.
 * `whole`: every one of them counts all accounts of this goal, not just some.
 */
export function savingsGoalSharing(
  goals: readonly { id: string; name: string; accountIds: readonly string[] }[],
  goal: { id: string; accountIds: readonly string[] },
): SavingsGoalSharing | null {
  const others = goals.filter(
    (other) =>
      other.id !== goal.id &&
      goal.accountIds.some((id) => other.accountIds.includes(id)),
  );
  const first = others[0];
  if (!first) return null;
  return {
    count: others.length,
    goal: first.name,
    whole: others.every((other) =>
      goal.accountIds.every((id) => other.accountIds.includes(id)),
    ),
  };
}
