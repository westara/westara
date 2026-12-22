/** Client-safe budget rules analytics — hit rate, gaps, and MoM delta. */

import { healBankBookingPayee } from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  type BudgetRuleRow,
  findMatchingBudgetRuleInOrder,
  payeeContainsFromDescription,
  prepareBudgetRuleMatchInput,
  ruleMatchesPreparedInput,
  shortPayeeDisplayLabel,
  sortBudgetRulesByPriority,
} from "@/lib/captain/budget/budget-rules-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { periodFromBudgetTransactionDate } from "@/lib/captain/budget/budget-transactions-shared";

export type BudgetRulesTopPayee = {
  payee: string;
  count: number;
  category: string;
};

export type BudgetRulesAnalytics = {
  year: number;
  month: number;
  /**
   * Set for a rolling window (Rules page: last 90 days, ending `windowEnd`).
   * Null for a calendar-month read (AI insights).
   */
  windowDays: number | null;
  totalTransactions: number;
  ruleAssistedCount: number;
  /** Lines with no correct covering rule. */
  uncoveredCount: number;
  hitRatePct: number | null;
  /** Prior calendar month hit rate (same household), when available. */
  previousHitRatePct: number | null;
  /** current − previous, percentage points; null when either side missing. */
  hitRateDeltaPct: number | null;
  ruleCount: number;
  topPayees: BudgetRulesTopPayee[];
  /** Recurring payees still not auto-sorted (suggest opportunity). */
  opportunityPayees: BudgetRulesTopPayee[];
  encouragingLine: string | null;
  /**
   * Per-rule audit over the same window (Rules page only). Null for a
   * calendar-month read.
   */
  ruleAudit: Record<string, BudgetRuleAuditStats> | null;
};

/**
 * What one rule did with the bookings in a window. Every match lands in
 * exactly one bucket: sorted + notApplied + taken === matches.
 */
export type BudgetRuleAuditStats = {
  /** Bookings the rule's pattern, flow and amount band match. */
  matches: number;
  /** Matches this rule wins (first by priority) that sit in its category. */
  sorted: number;
  /** Matches this rule wins that sit in another category: not applied. */
  notApplied: number;
  /** Matches a higher-ranked rule wins instead. */
  taken: number;
  /** Winning rule id → how many of this rule's matches it took. */
  takenBy: Record<string, number>;
};

/**
 * One pass over the window with the live matcher and priority order, so the
 * counts say what sorting really does. Rules with no match get zeros.
 */
export function computeBudgetRuleAudit(
  rules: BudgetRuleRow[],
  windowTx: ReadonlyArray<
    Pick<
      BudgetTransactionRow,
      "payee" | "amount" | "flow" | "category" | "bankPayee"
    >
  >,
): Record<string, BudgetRuleAuditStats> {
  const ranked = sortBudgetRulesByPriority(rules);
  const audit: Record<string, BudgetRuleAuditStats> = {};
  for (const rule of ranked) {
    audit[rule.id] = {
      matches: 0,
      sorted: 0,
      notApplied: 0,
      taken: 0,
      takenBy: {},
    };
  }
  for (const tx of windowTx) {
    const subject = prepareBudgetRuleMatchInput({
      payee: tx.payee,
      amount: tx.amount,
      flow: tx.flow,
      bankPayee: tx.bankPayee,
    });
    let winner: BudgetRuleRow | null = null;
    for (const rule of ranked) {
      if (!ruleMatchesPreparedInput(rule, subject)) continue;
      const stats = audit[rule.id];
      if (!stats) continue;
      stats.matches += 1;
      if (!winner) {
        winner = rule;
        if (tx.category === rule.category && tx.flow === rule.flow) {
          stats.sorted += 1;
        } else {
          stats.notApplied += 1;
        }
      } else {
        stats.taken += 1;
        stats.takenBy[winner.id] = (stats.takenBy[winner.id] ?? 0) + 1;
      }
    }
  }
  return audit;
}

/**
 * Worth a look: bookings it should sort are in another category, or every
 * match goes to another rule (the rule does nothing). A broad fallback that
 * loses some matches to a narrower rule is normal and not flagged.
 */
export function budgetRuleAuditNeedsLook(
  stats: BudgetRuleAuditStats | null | undefined,
): boolean {
  if (!stats) return false;
  if (stats.notApplied > 0) return true;
  return stats.matches > 0 && stats.taken === stats.matches;
}

function transactionsInMonth(
  transactions: BudgetTransactionRow[],
  year: number,
  month: number,
): BudgetTransactionRow[] {
  return transactions.filter((tx) => {
    const period = periodFromBudgetTransactionDate(tx.date);
    return period?.year === year && period?.month === month;
  });
}

type RuleAssistedTx = Pick<
  BudgetTransactionRow,
  "payee" | "amount" | "flow" | "category" | "bankPayee"
>;

/**
 * {@link isRuleAssistedTransaction} for many bookings against one rule list:
 * the rules are put in match order once, not once per booking.
 */
export function ruleAssistedChecker(
  rules: readonly BudgetRuleRow[],
): (tx: RuleAssistedTx) => boolean {
  const ranked = sortBudgetRulesByPriority(rules);
  return (tx) => {
    const match = findMatchingBudgetRuleInOrder(
      ranked,
      prepareBudgetRuleMatchInput({
        payee: tx.payee,
        amount: tx.amount,
        flow: tx.flow,
        bankPayee: tx.bankPayee,
      }),
    );
    if (!match) return false;
    return match.category === tx.category && match.flow === tx.flow;
  };
}

export function isRuleAssistedTransaction(
  rules: BudgetRuleRow[],
  tx: RuleAssistedTx,
): boolean {
  return ruleAssistedChecker(rules)(tx);
}

function hitRateForMonth(
  rules: BudgetRuleRow[],
  transactions: BudgetTransactionRow[],
  year: number,
  month: number,
): { total: number; assisted: number; hitRatePct: number | null } {
  const monthTx = transactionsInMonth(transactions, year, month);
  const assisted = monthTx.filter(ruleAssistedChecker(rules)).length;
  const total = monthTx.length;
  return {
    total,
    assisted,
    hitRatePct: total > 0 ? Math.round((assisted / total) * 100) : null,
  };
}

function previousCalendarMonth(
  year: number,
  month: number,
): { year: number; month: number } {
  if (month <= 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

function countPayees(
  txs: BudgetTransactionRow[],
): Map<string, BudgetRulesTopPayee> {
  const payeeCounts = new Map<string, BudgetRulesTopPayee>();
  for (const tx of txs) {
    const title = healBankBookingPayee(tx.payee).title || tx.payee.trim();
    const needle = payeeContainsFromDescription(tx.payee);
    const key = (needle || title).toLowerCase();
    if (!key) continue;
    const display = needle && /\d/.test(needle) ? needle : title;
    const existing = payeeCounts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      payeeCounts.set(key, {
        payee: display,
        count: 1,
        category: tx.category,
      });
    }
  }
  return payeeCounts;
}

/**
 * Pure analytics for Autopilot health: hit rate, MoM delta, gap opportunities.
 * Pass `allTransactions` spanning current + previous month when possible.
 */
export function computeBudgetRulesAnalytics(
  rules: BudgetRuleRow[],
  transactions: BudgetTransactionRow[],
  year: number,
  month: number,
): BudgetRulesAnalytics {
  const monthTx = transactionsInMonth(transactions, year, month);
  const core = summarizeRuleCoverage(rules, monthTx);
  const { hitRatePct, ruleAssistedCount } = core;

  const prev = previousCalendarMonth(year, month);
  const prevStats = hitRateForMonth(rules, transactions, prev.year, prev.month);
  const previousHitRatePct = prevStats.hitRatePct;
  const hitRateDeltaPct =
    hitRatePct != null && previousHitRatePct != null
      ? hitRatePct - previousHitRatePct
      : null;

  const encouragingLine =
    hitRatePct != null && hitRatePct >= 50
      ? `Rules are working for you — ${hitRatePct}\u00a0% of lines were auto-categorized this month.`
      : hitRatePct != null && hitRatePct >= 25
        ? `Rules helped with ${ruleAssistedCount} line${ruleAssistedCount === 1 ? "" : "s"} this month.`
        : null;

  return {
    year,
    month,
    windowDays: null,
    ruleAudit: null,
    ...core,
    previousHitRatePct,
    hitRateDeltaPct,
    ruleCount: rules.length,
    encouragingLine,
  };
}

/** Coverage over an already-cut list of bookings (a month or a rolling window). */
function summarizeRuleCoverage(
  rules: BudgetRuleRow[],
  windowTx: BudgetTransactionRow[],
): Pick<
  BudgetRulesAnalytics,
  | "totalTransactions"
  | "ruleAssistedCount"
  | "uncoveredCount"
  | "hitRatePct"
  | "topPayees"
  | "opportunityPayees"
> {
  const isAssisted = ruleAssistedChecker(rules);
  const assisted: BudgetTransactionRow[] = [];
  const uncovered: BudgetTransactionRow[] = [];
  for (const tx of windowTx) {
    (isAssisted(tx) ? assisted : uncovered).push(tx);
  }

  // Longer than a podium so the page example can skip transfers and
  // uncategorized lines and still find a payee that teaches a category.
  const topPayees = [...countPayees(assisted).values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 25);

  // Opportunities: uncovered payees with ≥2 lines (worth a durable rule)
  const opportunityPayees = [...countPayees(uncovered).values()]
    .filter((p) => p.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const totalTransactions = windowTx.length;
  const ruleAssistedCount = assisted.length;
  return {
    totalTransactions,
    ruleAssistedCount,
    uncoveredCount: uncovered.length,
    hitRatePct:
      totalTransactions > 0
        ? Math.round((ruleAssistedCount / totalTransactions) * 100)
        : null,
    topPayees,
    opportunityPayees,
  };
}

/** Rules page status window: same "recent" sense as the To review rows. */
export const BUDGET_RULES_RECENT_DAYS = 90;

/** First ISO day of a window of `days` days ending on `todayIso` (inclusive). */
export function recentWindowStartIso(todayIso: string, days: number): string {
  const day = todayIso.trim().slice(0, 10);
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return day;
  const cursor = new Date(Date.UTC(year, month - 1, date));
  cursor.setUTCDate(cursor.getUTCDate() - (days - 1));
  return cursor.toISOString().slice(0, 10);
}

/**
 * Rules page status: share of bookings in the last `days` days (ending
 * today, inclusive) that a rule sorted correctly. No month-over-month delta.
 */
export function computeBudgetRulesRecentAnalytics(
  rules: BudgetRuleRow[],
  transactions: BudgetTransactionRow[],
  todayIso: string,
  days: number = BUDGET_RULES_RECENT_DAYS,
): BudgetRulesAnalytics {
  const end = todayIso.trim().slice(0, 10);
  const start = recentWindowStartIso(end, days);
  const windowTx = transactions.filter((tx) => {
    const day = tx.date.slice(0, 10);
    return day >= start && day <= end;
  });
  const [year, month] = end.split("-").map(Number);
  return {
    year,
    month,
    windowDays: days,
    ...summarizeRuleCoverage(rules, windowTx),
    // Per-rule counts use every booking given, like a rule's details list:
    // a yearly payment must not read as "No matches" for most of the year.
    ruleAudit: computeBudgetRuleAudit(rules, transactions),
    previousHitRatePct: null,
    hitRateDeltaPct: null,
    ruleCount: rules.length,
    encouragingLine: null,
  };
}

/** Actions used by ops tenant support to surface Autopilot engagement. */
export const BUDGET_RULES_FUNNEL_AUDIT_ACTIONS = [
  "budget.rules.suggest_shown",
  "budget.rules.suggest_accepted",
] as const;

export function summarizeAutopilotFunnelFromAuditCounts(
  counts: ReadonlyMap<string, number>,
  windowDays = 7,
): { shown: number; accepted: number; message: string | null } {
  const shown = counts.get("budget.rules.suggest_shown") ?? 0;
  const accepted = counts.get("budget.rules.suggest_accepted") ?? 0;
  if (shown === 0 && accepted === 0) {
    return { shown: 0, accepted: 0, message: null };
  }
  const message = `Autopilot: ${shown} suggest view${shown === 1 ? "" : "s"} · ${accepted} accept${accepted === 1 ? "" : "s"} (last ${windowDays}d)`;
  return { shown, accepted, message };
}

/** Whether the analytics panel should push Suggest rules. */
export function shouldSurfaceSuggestOpportunity(
  analytics: Pick<
    BudgetRulesAnalytics,
    "hitRatePct" | "uncoveredCount" | "opportunityPayees" | "totalTransactions"
  >,
): boolean {
  if (analytics.totalTransactions < 3) return false;
  if (analytics.opportunityPayees.length > 0) return true;
  if (analytics.hitRatePct != null && analytics.hitRatePct < 50) return true;
  return analytics.uncoveredCount >= 5;
}

/** Session key for Autopilot analytics KPI strip expand state. */
export const AUTOPILOT_ANALYTICS_STRIP_STORAGE_KEY =
  "budget-autopilot-analytics-expanded";

/** Compact opportunity line for copy builders. */
export function formatOpportunityPayeeList(
  payees: BudgetRulesTopPayee[],
  limit = 2,
): string {
  return payees
    .slice(0, limit)
    .map((p) => `${shortPayeeDisplayLabel(p.payee)} (${p.count}×)`)
    .join(", ");
}
