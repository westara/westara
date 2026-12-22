/**
 * Classify overlapping budget rules by normalized needle, flow, category,
 * and amount band — used for create/update guards and list pills.
 */

import { normalizePayeeNeedle } from "@/lib/captain/budget/budget-payee-needle-shared";
import type {
  BudgetRuleCandidate,
  BudgetRuleRow,
} from "@/lib/captain/budget/budget-rules-shared";

/** Trailing legal forms stripped for conflict comparison only (not storage). */
const LEGAL_FORM_TAIL =
  /(?:^|\s+)(?:gmbh|ag|se|kg|ohg|e\.?\s*k\.?|ug|inc\.?|ltd\.?|llc|s\.?a\.?r\.?l\.?|sarl|bv)\s*\.?$/i;

const TRAILING_PUNCT = /[\s.,;:/\\|_+-]+$/;

export type BudgetRuleConflictBuckets = {
  exact: BudgetRuleRow[];
  sameNeedleOtherCategory: BudgetRuleRow[];
  broader: BudgetRuleRow[];
  narrower: BudgetRuleRow[];
  crossFlowTwin: BudgetRuleRow[];
};

/** Collapse whitespace / fold letters, then strip trailing legal forms for comparison. */
export function normalizeRulePattern(value: string): string {
  let needle = normalizePayeeNeedle(value);
  if (!needle) return "";
  for (let i = 0; i < 4; i += 1) {
    const stripped = needle
      .replace(LEGAL_FORM_TAIL, "")
      .replace(TRAILING_PUNCT, "")
      .trim();
    if (stripped === needle) break;
    needle = stripped;
  }
  return needle;
}

function amountBandKey(
  amountMin: number | null | undefined,
  amountMax: number | null | undefined,
): string {
  const min =
    amountMin == null || !Number.isFinite(amountMin)
      ? ""
      : amountMin.toFixed(2);
  const max =
    amountMax == null || !Number.isFinite(amountMax)
      ? ""
      : amountMax.toFixed(2);
  return `${min}|${max}`;
}

function sameAmountBand(
  left: Pick<BudgetRuleCandidate, "amountMin" | "amountMax">,
  right: Pick<BudgetRuleCandidate, "amountMin" | "amountMax">,
): boolean {
  return (
    amountBandKey(left.amountMin, left.amountMax) ===
    amountBandKey(right.amountMin, right.amountMax)
  );
}

/**
 * Bucket existing rules that conflict with a candidate.
 * `exact` = same normalized needle + flow + category + amount band
 * (including Account transfer). Cross-flow twins are informational only.
 */
export function findRuleConflicts(
  existing: readonly BudgetRuleRow[],
  candidate: BudgetRuleCandidate,
  excludeId?: string,
): BudgetRuleConflictBuckets {
  const needle = normalizeRulePattern(candidate.payeeContains);
  if (!needle) {
    return {
      exact: [],
      sameNeedleOtherCategory: [],
      broader: [],
      narrower: [],
      crossFlowTwin: [],
    };
  }

  const exact: BudgetRuleRow[] = [];
  const sameNeedleOtherCategory: BudgetRuleRow[] = [];
  const broader: BudgetRuleRow[] = [];
  const narrower: BudgetRuleRow[] = [];
  const crossFlowTwin: BudgetRuleRow[] = [];

  for (const rule of existing) {
    if (excludeId && rule.id === excludeId) continue;
    const existingNeedle = normalizeRulePattern(rule.payeeContains);
    if (!existingNeedle) continue;

    if (existingNeedle === needle) {
      if (rule.flow !== candidate.flow) {
        crossFlowTwin.push(rule);
        continue;
      }
      if (rule.category === candidate.category) {
        if (sameAmountBand(rule, candidate)) {
          exact.push(rule);
        } else {
          // Same needle/flow/category with a different amount band still overlaps.
          sameNeedleOtherCategory.push(rule);
        }
      } else {
        sameNeedleOtherCategory.push(rule);
      }
      continue;
    }

    if (rule.flow !== candidate.flow) continue;

    if (needle.includes(existingNeedle)) {
      broader.push(rule);
    } else if (existingNeedle.includes(needle)) {
      narrower.push(rule);
    }
  }

  return {
    exact,
    sameNeedleOtherCategory,
    broader,
    narrower,
    crossFlowTwin,
  };
}

/**
 * Id of a true exact duplicate (same flow, normalized pattern, category, and
 * amount band). The caller already scoped the rows to one user. A neighbour
 * that shares only the pattern is not an id.
 */
export function exactDuplicateRuleId(
  existing: readonly BudgetRuleRow[],
  candidate: BudgetRuleCandidate,
  excludeId?: string,
): string | undefined {
  return findRuleConflicts(existing, candidate, excludeId).exact[0]?.id;
}

/** Flat list for legacy callers — same-flow overlaps only (not cross-flow twins). */
export function conflictRulesAsDuplicates(
  buckets: BudgetRuleConflictBuckets,
): BudgetRuleRow[] {
  const seen = new Set<string>();
  const out: BudgetRuleRow[] = [];
  for (const rule of [
    ...buckets.exact,
    ...buckets.sameNeedleOtherCategory,
    ...buckets.broader,
    ...buckets.narrower,
  ]) {
    if (seen.has(rule.id)) continue;
    seen.add(rule.id);
    out.push(rule);
  }
  return out;
}

/** Thin wrapper — same-flow overlaps (exact, other category, broader, narrower). */
export function findDuplicateBudgetRules(
  rules: BudgetRuleRow[],
  candidate: BudgetRuleCandidate,
  excludeId?: string,
): BudgetRuleRow[] {
  return conflictRulesAsDuplicates(
    findRuleConflicts(rules, candidate, excludeId),
  );
}

/** Skip suggest/create proposals that are exact or covered by a broader same-category rule. */
export function isSuggestCandidateBlockedByConflicts(
  rules: readonly BudgetRuleRow[],
  candidate: BudgetRuleCandidate,
): boolean {
  const conflicts = findRuleConflicts(rules, candidate);
  if (conflicts.exact.length > 0) return true;
  return conflicts.broader.some((rule) => rule.category === candidate.category);
}

/** Dedupe key for suggestion batches — normalized needle + flow. */
export function budgetRuleSuggestDedupeKey(
  payeeContains: string,
  flow: string,
): string {
  return `${normalizeRulePattern(payeeContains)}\0${flow}`;
}

/** Keep first suggestion per needle+flow (order preserved). */
export function dedupeBudgetRuleSuggestionsByNeedleFlow<
  T extends { payeeContains: string; flow: string },
>(suggestions: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of suggestions) {
    const key = budgetRuleSuggestDedupeKey(row.payeeContains, row.flow);
    if (!key.startsWith("\0") && seen.has(key)) continue;
    if (!key.startsWith("\0")) seen.add(key);
    out.push(row);
  }
  return out;
}

/** Exact twin groups for list cleanup (oldest first within each group). */
export function groupExactDuplicateBudgetRules(
  rules: readonly BudgetRuleRow[],
): BudgetRuleRow[][] {
  const groups: BudgetRuleRow[][] = [];
  const seen = new Set<string>();
  for (const rule of rules) {
    if (seen.has(rule.id)) continue;
    const conflicts = findRuleConflicts(rules, rule, rule.id);
    if (conflicts.exact.length === 0) continue;
    const group = [rule, ...conflicts.exact].toSorted((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
    for (const row of group) seen.add(row.id);
    if (group.length >= 2) groups.push(group);
  }
  return groups;
}

/** List-card conflict pills: exact vs soft overlap vs cross-flow info. */
export type BudgetRuleListConflictSummary = {
  exactCount: number;
  overlapCount: number;
  hasCrossFlowTwin: boolean;
};

export function summarizeBudgetRuleListConflicts(
  rules: readonly BudgetRuleRow[],
  ruleId: string,
): BudgetRuleListConflictSummary {
  const rule = rules.find((row) => row.id === ruleId);
  if (!rule) {
    return { exactCount: 0, overlapCount: 0, hasCrossFlowTwin: false };
  }
  const conflicts = findRuleConflicts(rules, rule, ruleId);
  return {
    exactCount: conflicts.exact.length,
    overlapCount:
      conflicts.sameNeedleOtherCategory.length +
      conflicts.broader.length +
      conflicts.narrower.length,
    hasCrossFlowTwin: conflicts.crossFlowTwin.length > 0,
  };
}

/**
 * Rule that stays when removing an exact twin: most recently applied if any,
 * otherwise the oldest (createdAt).
 */
export function pickBudgetRuleDuplicateKeeper(
  group: readonly BudgetRuleRow[],
): BudgetRuleRow {
  if (group.length === 0) {
    throw new Error("pickBudgetRuleDuplicateKeeper requires a non-empty group");
  }
  const applied = group.filter((row) => row.lastAppliedAt);
  if (applied.length > 0) {
    const sortedApplied = applied.toSorted((a, b) =>
      (b.lastAppliedAt ?? "").localeCompare(a.lastAppliedAt ?? ""),
    );
    const firstApplied = sortedApplied[0];
    if (firstApplied) return firstApplied;
  }
  const sortedOldest = group.toSorted((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const oldest = sortedOldest[0];
  if (!oldest) {
    throw new Error("pickBudgetRuleDuplicateKeeper requires a non-empty group");
  }
  return oldest;
}

/** Given a card rule in an exact group, which id to delete (the non-keeper). */
export function resolveBudgetRuleDuplicateRemoval(
  group: readonly BudgetRuleRow[],
  fromRuleId: string,
): { keep: BudgetRuleRow; remove: BudgetRuleRow } | null {
  if (group.length < 2) return null;
  const keep = pickBudgetRuleDuplicateKeeper(group);
  if (fromRuleId !== keep.id) {
    const remove = group.find((row) => row.id === fromRuleId);
    if (!remove) return null;
    return { keep, remove };
  }
  const remove = group.find((row) => row.id !== keep.id);
  if (!remove) return null;
  return { keep, remove };
}
