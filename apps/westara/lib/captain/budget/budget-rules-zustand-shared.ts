/**
 * 90-day Regel-Zustand for one owner. No database.
 * The monthly activity strip is a different number and stays untouched.
 */

import {
  type BudgetFlow,
  UNCATEGORIZED_BUDGET_CATEGORY,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  findRuleConflicts,
  groupExactDuplicateBudgetRules,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import { ruleAssistedChecker } from "@/lib/captain/budget/budget-rules-analytics-shared";
import type {
  BudgetRuleCandidate,
  BudgetRuleRow,
} from "@/lib/captain/budget/budget-rules-shared";
import type { BudgetRuleSuggestion } from "@/lib/captain/budget/budget-rules-suggest-engine-shared";

export const BUDGET_RULES_ZUSTAND_WINDOW_DAYS = 90;
export const BUDGET_RULES_ZUSTAND_CARD_PREVIEW = 3;
export const BUDGET_RULES_ZUSTAND_UNUSED_MONTHS = 12;

export type BudgetRulesZustandBooking = {
  date: string;
  payee: string;
  bankPayee?: string | null;
  amount: number;
  flow: BudgetFlow;
  category: string;
  splitRole?: "identity" | "leg" | null;
};

export type BudgetRulesZustandScore = {
  scored: number;
  ruleAgrees: number;
  categorizedWithout: number;
  autoCount: number;
  pct: number | null;
};

export type BudgetRulesZustandChip =
  | "suggestions"
  | "duplicates"
  | "unused"
  /** Audit: not-applied matches, or every match taken by another rule. */
  | "attention"
  /** Audit: no booking matched in the last 90 days. */
  | "noMatches";

export type BudgetRulesZustandSnapshot = BudgetRulesZustandScore & {
  ownerId: string;
  duplicateGroupCount: number;
  duplicateRuleIds: string[];
  unusedRuleIds: string[];
  ownerRuleIds: string[];
  ownerRuleCount: number;
  suggestionsEnabled: boolean;
  canWrite: boolean;
};

export type ZustandSuggestionRef = {
  ownerId: string;
  payeeContains: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function budgetRulesZustandWindowStart(todayIso: string): string {
  const [year, month, day] = todayIso.slice(0, 10).split("-").map(Number);
  const utc = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  return new Date(utc - BUDGET_RULES_ZUSTAND_WINDOW_DAYS * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function inWindow(date: string, today: string): boolean {
  const day = date.slice(0, 10);
  const start = budgetRulesZustandWindowStart(today);
  return day >= start && day <= today.slice(0, 10);
}

export function scoreBudgetRulesZustand(input: {
  rules: readonly BudgetRuleRow[];
  bookings: readonly BudgetRulesZustandBooking[];
  today: string;
}): BudgetRulesZustandScore {
  const isAssisted = ruleAssistedChecker(input.rules);
  let scored = 0;
  let ruleAgrees = 0;
  let categorizedWithout = 0;
  for (const row of input.bookings) {
    if (row.splitRole === "identity") continue;
    if (!inWindow(row.date, input.today)) continue;
    scored += 1;
    const agrees = isAssisted({
      payee: row.payee,
      bankPayee: row.bankPayee ?? null,
      amount: row.amount,
      flow: row.flow,
      category: row.category,
    });
    if (agrees) {
      ruleAgrees += 1;
    } else if (row.category !== UNCATEGORIZED_BUDGET_CATEGORY) {
      categorizedWithout += 1;
    }
  }
  const autoCount = ruleAgrees + categorizedWithout;
  return {
    scored,
    ruleAgrees,
    categorizedWithout,
    autoCount,
    pct: scored === 0 ? null : Math.round((autoCount / scored) * 100),
  };
}

function plusMonths(iso: string, months: number): number {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return Number.NaN;
  const next = new Date(parsed);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next.getTime();
}

/** Created more than 12 months ago, and never applied or applied more than 12 months ago. */
export function isBudgetRuleUnused(
  rule: Pick<BudgetRuleRow, "createdAt" | "lastAppliedAt">,
  now: Date,
): boolean {
  const createdLimit = plusMonths(
    rule.createdAt,
    BUDGET_RULES_ZUSTAND_UNUSED_MONTHS,
  );
  if (!Number.isFinite(createdLimit) || now.getTime() <= createdLimit) {
    return false;
  }
  if (rule.lastAppliedAt == null) return true;
  const appliedLimit = plusMonths(
    rule.lastAppliedAt,
    BUDGET_RULES_ZUSTAND_UNUSED_MONTHS,
  );
  if (!Number.isFinite(appliedLimit)) return true;
  return now.getTime() > appliedLimit;
}

export function exactDuplicateRuleIds(
  rules: readonly BudgetRuleRow[],
): string[] {
  const ids: string[] = [];
  for (const group of groupExactDuplicateBudgetRules(rules)) {
    for (const rule of group) ids.push(rule.id);
  }
  return ids;
}

export function zustandListRuleIds(
  chip: BudgetRulesZustandChip | null,
  duplicateRuleIds: readonly string[],
  unusedRuleIds: readonly string[],
  audit: {
    attentionRuleIds: readonly string[];
    noMatchRuleIds: readonly string[];
  } = { attentionRuleIds: [], noMatchRuleIds: [] },
): ReadonlySet<string> | null {
  if (chip === "duplicates") return new Set(duplicateRuleIds);
  if (chip === "unused") return new Set(unusedRuleIds);
  if (chip === "attention") return new Set(audit.attentionRuleIds);
  if (chip === "noMatches") return new Set(audit.noMatchRuleIds);
  return null;
}

export function zustandSuggestionsEnabled(
  filterUserIds: readonly string[],
  ownerId: string,
): boolean {
  return filterUserIds.length === 1 && filterUserIds[0] === ownerId;
}

function candidateFromSuggestion(
  suggestion: Pick<
    BudgetRuleSuggestion,
    "payeeContains" | "category" | "flow" | "amountMin" | "amountMax"
  >,
): BudgetRuleCandidate {
  return {
    payeeContains: suggestion.payeeContains,
    category: suggestion.category,
    flow: suggestion.flow,
    amountMin: suggestion.amountMin ?? null,
    amountMax: suggestion.amountMax ?? null,
  };
}

/** Future-only Übernehmen. Overlap and non-create rows stay on Anpassen. */
export function suggestionCanTakeOver(
  suggestion: Pick<
    BudgetRuleSuggestion,
    "action" | "payeeContains" | "category" | "flow" | "amountMin" | "amountMax"
  >,
  rules: readonly BudgetRuleRow[],
): boolean {
  if (suggestion.action !== "create") return false;
  const conflicts = findRuleConflicts(
    rules,
    candidateFromSuggestion(suggestion),
  );
  return (
    conflicts.exact.length === 0 &&
    conflicts.sameNeedleOtherCategory.length === 0 &&
    conflicts.broader.length === 0 &&
    conflicts.narrower.length === 0
  );
}

export function suggestionOverlap(
  suggestion: Pick<
    BudgetRuleSuggestion,
    "action" | "payeeContains" | "category" | "flow" | "amountMin" | "amountMax"
  >,
  rules: readonly BudgetRuleRow[],
): { ids: string[]; total: number } | null {
  if (suggestionCanTakeOver(suggestion, rules)) return null;
  const conflicts = findRuleConflicts(
    rules,
    candidateFromSuggestion(suggestion),
  );
  const group =
    conflicts.exact.length > 0
      ? conflicts.exact
      : conflicts.sameNeedleOtherCategory.length > 0
        ? conflicts.sameNeedleOtherCategory
        : conflicts.broader.length > 0
          ? conflicts.broader
          : conflicts.narrower;
  if (group.length === 0) return null;
  return {
    ids: group.slice(0, 3).map((rule) => rule.id),
    total: group.length,
  };
}

export function suggestionShowsAiChip(origin: "grok" | undefined): boolean {
  return origin === "grok";
}

export function zustandSuggestionCards<T>(
  rows: readonly T[],
  expanded: boolean,
): T[] {
  if (expanded) return [...rows];
  return rows.slice(0, BUDGET_RULES_ZUSTAND_CARD_PREVIEW);
}

export function scoreZustandForOwner(input: {
  ownerId: string;
  allowedOwnerIds: readonly string[];
  rulesByOwner: Readonly<Record<string, readonly BudgetRuleRow[]>>;
  bookingsByOwner: Readonly<
    Record<string, readonly BudgetRulesZustandBooking[]>
  >;
  today: string;
  suggestions?: readonly ZustandSuggestionRef[];
}): BudgetRulesZustandScore & {
  duplicateGroupCount: number;
  suggestions: ZustandSuggestionRef[];
} {
  const empty: BudgetRulesZustandScore & {
    duplicateGroupCount: number;
    suggestions: ZustandSuggestionRef[];
  } = {
    scored: 0,
    ruleAgrees: 0,
    categorizedWithout: 0,
    autoCount: 0,
    pct: null,
    duplicateGroupCount: 0,
    suggestions: [],
  };
  if (!input.allowedOwnerIds.includes(input.ownerId)) return empty;
  const rules = input.rulesByOwner[input.ownerId] ?? [];
  const score = scoreBudgetRulesZustand({
    rules,
    bookings: input.bookingsByOwner[input.ownerId] ?? [],
    today: input.today,
  });
  return {
    ...score,
    duplicateGroupCount: groupExactDuplicateBudgetRules(rules).length,
    suggestions: (input.suggestions ?? []).filter(
      (row) => row.ownerId === input.ownerId,
    ),
  };
}
