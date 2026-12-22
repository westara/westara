/**
 * Autopilot rule suggestion — coverage, Grok sanitize, and public types.
 * Clustering / local proposals live in budget-rules-suggest-engine-shared.ts.
 */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  isArt9ExcludedCategory,
  matchesArt9CustomLabel,
} from "@/lib/captain/ai/art9-exclusions-shared";
import { bankBookingHeadline } from "@/lib/captain/budget/bank-booking-identity-shared";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetCustomCategory } from "@/lib/captain/budget/budget-custom-categories-shared";
import {
  dedupeBudgetRuleSuggestionsByNeedleFlow,
  isSuggestCandidateBlockedByConflicts,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import {
  type BudgetRuleCandidate,
  type BudgetRuleRow,
  normalizePayeeMatchText,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  BUDGET_RULE_SUGGEST_MAX,
  BUDGET_RULE_SUGGEST_MIN_CONSISTENCY,
  BUDGET_RULE_SUGGEST_MIN_COUNT,
  BUDGET_RULE_SUGGEST_MIN_DISTINCT_DATES,
  BUDGET_RULE_SUGGEST_MIN_NEEDLE_SCORE,
  BUDGET_RULE_SUGGEST_MIN_NEW_HITS,
  BUDGET_RULE_SUGGEST_PREVIEW_MAX,
  type BudgetRuleSuggestCluster,
  type BudgetRuleSuggestion,
  type BudgetRuleSuggestionAction,
  type BudgetRuleSuggestionConfidence,
  type BudgetRuleSuggestPreviewTx,
  type BudgetRuleSuggestTransaction,
  confidenceForCluster,
  countUncoveredRuleMatches,
  findBestExistingRuleForSuggest,
  isRefusedSuggestNeedle,
  isSuggestTransactionCovered,
  isWeakSuggestCategory,
  resolveAcceptableRuleCategory,
  scoreNeedleSpecificity,
  sortSuggestionsByQuality,
} from "@/lib/captain/budget/budget-rules-suggest-engine-shared";

export type {
  BudgetRuleSuggestAmountBand,
  BudgetRuleSuggestCluster,
  BudgetRuleSuggestion,
  BudgetRuleSuggestionAction,
  BudgetRuleSuggestionConfidence,
  BudgetRuleSuggestPreviewTx,
  BudgetRuleSuggestTransaction,
} from "@/lib/captain/budget/budget-rules-suggest-engine-shared";

export {
  BUDGET_RULE_SUGGEST_HISTORY_TX_CAP,
  BUDGET_RULE_SUGGEST_MAX,
  BUDGET_RULE_SUGGEST_MIN_CONSISTENCY,
  BUDGET_RULE_SUGGEST_MIN_COUNT,
  BUDGET_RULE_SUGGEST_MIN_DISTINCT_DATES,
  BUDGET_RULE_SUGGEST_MIN_NEEDLE_SCORE,
  BUDGET_RULE_SUGGEST_MIN_NEW_HITS,
  BUDGET_RULE_SUGGEST_PREVIEW_MAX,
  buildClusters,
  capTransactionsForSuggest,
  countRuleMatches,
  countUncoveredRuleMatches,
  filterSuggestionsWithAcceptableCategories,
  isRefusedSuggestNeedle,
  isSuggestTransactionCovered,
  isWeakSuggestCategory,
  proposeRulesLocal,
  resolveAcceptableRuleCategory,
  scoreNeedleSpecificity,
  sortSuggestionsByQuality,
  suggestTransactionMatchInput,
  toSuggestTransaction,
} from "@/lib/captain/budget/budget-rules-suggest-engine-shared";

export type BudgetRulesCoverageStats = {
  totalTransactions: number;
  coveredCount: number;
  /** 0–100, null when no transactions. */
  coveragePct: number | null;
  projectedCoveredCount: number;
  projectedCoveragePct: number | null;
};

/** A multi-member booking set stays local, including the platform key. */
export function budgetRulesSuggestCallsModel(
  includesOtherMembers: boolean,
): boolean {
  return !includesOtherMembers;
}

function suggestionCarriesArt9(suggestion: BudgetRuleSuggestion): boolean {
  return (
    isArt9ExcludedCategory(suggestion.category) ||
    matchesArt9CustomLabel(suggestion.payeeContains)
  );
}

/**
 * Grok may refine a cluster it returned. A cluster it omitted stays local.
 * Cash-withdrawal pins stay first and sit outside the cap. Art. 9 rows stay
 * local and never take a model origin.
 */
export function mergeGrokAndLocalSuggestions(
  local: readonly BudgetRuleSuggestion[],
  grok: readonly BudgetRuleSuggestion[],
  options: {
    maxSuggestions?: number;
    existingRules?: readonly BudgetRuleRow[];
  } = {},
): BudgetRuleSuggestion[] {
  const max = options.maxSuggestions ?? BUDGET_RULE_SUGGEST_MAX;
  const existingRules = options.existingRules ?? [];
  const pinned = local.filter(
    (s) => s.cashWithdrawal === true && s.action !== "skip",
  );
  const pinnedClusters = new Set(pinned.map((s) => s.clusterId));
  const grokKept = grok.filter(
    (s) =>
      s.action !== "skip" &&
      !pinnedClusters.has(s.clusterId) &&
      !isCashWithdrawalRuleNeedle(s.payeeContains) &&
      !suggestionCarriesArt9(s),
  );
  const grokByCluster = new Map<string, BudgetRuleSuggestion>();
  for (const row of grokKept) {
    grokByCluster.set(row.clusterId, row);
  }

  const localClusterIds = new Set<string>();
  const merged: BudgetRuleSuggestion[] = [];
  for (const row of local) {
    if (row.action === "skip" || pinnedClusters.has(row.clusterId)) continue;
    localClusterIds.add(row.clusterId);
    const grokRow = grokByCluster.get(row.clusterId);
    if (grokRow && !suggestionCarriesArt9(row)) {
      merged.push(grokRow);
    } else {
      merged.push(row);
    }
  }
  for (const row of grokKept) {
    if (localClusterIds.has(row.clusterId)) continue;
    merged.push(row);
  }

  const deduped = dedupeBudgetRuleSuggestionsByNeedleFlow(merged);
  const unblocked = deduped.filter(
    (row) =>
      !isSuggestCandidateBlockedByConflicts(existingRules, {
        payeeContains: row.payeeContains,
        amountMin: row.amountMin ?? null,
        amountMax: row.amountMax ?? null,
        category: row.category,
        flow: row.flow,
      }),
  );
  const capped = sortSuggestionsByQuality(unblocked).slice(0, max);
  return [...pinned, ...capped];
}

/** Build a capped sample for client-side match recount + coverage projection. */
export function buildSuggestPreviewSample(
  transactions: readonly BudgetRuleSuggestTransaction[],
  max = BUDGET_RULE_SUGGEST_PREVIEW_MAX,
): BudgetRuleSuggestPreviewTx[] {
  const mapTx = (
    tx: BudgetRuleSuggestTransaction,
  ): BudgetRuleSuggestPreviewTx => ({
    payee: tx.payee,
    amount: tx.amount,
    flow: tx.flow,
    category: tx.category,
    bankPayee: tx.bankPayee ?? null,
  });
  if (transactions.length <= max) {
    return transactions.map(mapTx);
  }
  const sorted = [...transactions].sort(
    (a, b) => Math.abs(b.amount) - Math.abs(a.amount),
  );
  return sorted.slice(0, max).map(mapTx);
}

/**
 * Coverage of transactions by existing rules (correct category).
 * Projected coverage adds virtual create/update suggestions.
 */
export function computeRulesCoverageStats(
  transactions: readonly BudgetRuleSuggestTransaction[],
  existingRules: readonly BudgetRuleRow[],
  acceptedSuggestions: readonly BudgetRuleSuggestion[] = [],
): BudgetRulesCoverageStats {
  const totalTransactions = transactions.length;
  if (totalTransactions === 0) {
    return {
      totalTransactions: 0,
      coveredCount: 0,
      coveragePct: null,
      projectedCoveredCount: 0,
      projectedCoveragePct: null,
    };
  }

  const coveredCount = transactions.filter((tx) =>
    isSuggestTransactionCovered(existingRules, tx),
  ).length;

  const virtualRules: BudgetRuleRow[] = existingRules.map((r) => ({ ...r }));
  const now = "1970-01-01T00:00:00.000Z";
  for (const suggestion of acceptedSuggestions) {
    if (suggestion.action === "skip") continue;
    if (suggestion.action === "update" && suggestion.existingRuleId) {
      const idx = virtualRules.findIndex(
        (r) => r.id === suggestion.existingRuleId,
      );
      if (idx >= 0) {
        const prev = virtualRules[idx];
        if (!prev) continue;
        virtualRules[idx] = {
          ...prev,
          payeeContains: suggestion.payeeContains,
          amountMin: suggestion.amountMin ?? null,
          amountMax: suggestion.amountMax ?? null,
          category: suggestion.category,
          flow: suggestion.flow,
        };
        continue;
      }
    }
    virtualRules.push({
      id: `virtual-${suggestion.clusterId}`,
      payeeContains: suggestion.payeeContains,
      amountMin: suggestion.amountMin ?? null,
      amountMax: suggestion.amountMax ?? null,
      category: suggestion.category,
      flow: suggestion.flow,
      priority: suggestion.priority ?? 100,
      lastAppliedAt: null,
      createdAt: now,
    });
  }

  const projectedCoveredCount = transactions.filter((tx) =>
    isSuggestTransactionCovered(virtualRules, tx),
  ).length;

  return {
    totalTransactions,
    coveredCount,
    coveragePct: Math.round((coveredCount / totalTransactions) * 100),
    projectedCoveredCount,
    projectedCoveragePct: Math.round(
      (projectedCoveredCount / totalTransactions) * 100,
    ),
  };
}

/** Raw suggestion row from Grok structured output (pre-sanitize). */
export type BudgetRuleGrokSuggestionDraft = {
  action: BudgetRuleSuggestionAction;
  payeeContains: string;
  amountMin?: number | null;
  amountMax?: number | null;
  category: string;
  flow: BudgetFlow;
  priority?: number;
  rationale?: string;
  confidence?: BudgetRuleSuggestionConfidence;
  existingRuleId?: string | null;
  clusterId: string;
};

/**
 * Post-process Grok drafts: needle specificity, update linkage, confidence
 * caps, max count. Pure — unit-tested without network.
 */
export function sanitizeGrokRuleSuggestions(
  drafts: readonly BudgetRuleGrokSuggestionDraft[],
  clusters: readonly BudgetRuleSuggestCluster[],
  existingRules: readonly BudgetRuleRow[] = [],
  options: {
    maxSuggestions?: number;
    customCategories?: readonly BudgetCustomCategory[];
    matchUniverse?: readonly BudgetRuleSuggestTransaction[];
  } = {},
): BudgetRuleSuggestion[] {
  const max = options.maxSuggestions ?? BUDGET_RULE_SUGGEST_MAX;
  const custom = options.customCategories ?? [];
  const byClusterId = new Map(clusters.map((c) => [c.id, c]));
  // Prompt ids are IBAN-redacted; map an unambiguous redacted id back.
  const ambiguousPromptIds = new Set<string>();
  for (const c of clusters) {
    const promptId = redactIbanLikeTokens(c.id);
    if (promptId === c.id) continue;
    if (byClusterId.has(promptId)) ambiguousPromptIds.add(promptId);
    else byClusterId.set(promptId, c);
  }
  for (const promptId of ambiguousPromptIds) byClusterId.delete(promptId);
  const rulesById = new Map(existingRules.map((r) => [r.id, r]));
  const universe = options.matchUniverse;
  const out: BudgetRuleSuggestion[] = [];

  for (const draft of drafts) {
    if (out.length >= max) break;
    if (draft.action === "skip") continue;

    const cluster = byClusterId.get(draft.clusterId);
    if (!cluster || cluster.alreadyCovered) continue;
    if (cluster.count < BUDGET_RULE_SUGGEST_MIN_COUNT) continue;
    if (cluster.distinctDateCount < BUDGET_RULE_SUGGEST_MIN_DISTINCT_DATES) {
      continue;
    }
    if (cluster.categoryConsistency < BUDGET_RULE_SUGGEST_MIN_CONSISTENCY) {
      continue;
    }

    const needle = normalizePayeeMatchText(draft.payeeContains).slice(0, 64);
    const needleScore = scoreNeedleSpecificity(needle);
    if (isRefusedSuggestNeedle(needle)) continue;
    if (needleScore < BUDGET_RULE_SUGGEST_MIN_NEEDLE_SCORE) continue;
    if (needle.length < 2) continue;

    const flow: BudgetFlow = draft.flow === "income" ? "income" : "expense";
    const category = resolveAcceptableRuleCategory(
      draft.category || cluster.dominantCategory,
      flow,
      custom,
    );
    if (!category || isWeakSuggestCategory(category)) continue;

    let amountMin =
      draft.amountMin != null && Number.isFinite(draft.amountMin)
        ? draft.amountMin
        : null;
    let amountMax =
      draft.amountMax != null && Number.isFinite(draft.amountMax)
        ? draft.amountMax
        : null;
    if (amountMin != null && amountMin <= 0) amountMin = null;
    if (amountMax != null && amountMax <= 0) amountMax = null;
    if (amountMin != null && amountMax != null && amountMin > amountMax) {
      amountMin = null;
      amountMax = null;
    }

    const candidate: BudgetRuleCandidate = {
      payeeContains: needle,
      amountMin,
      amountMax,
      category,
      flow,
    };

    let action: BudgetRuleSuggestionAction =
      draft.action === "update" ? "update" : "create";
    let existingRuleId: string | undefined;

    if (action === "update" && draft.existingRuleId) {
      const existing = rulesById.get(draft.existingRuleId);
      if (existing && existing.flow === flow) {
        existingRuleId = existing.id;
      }
    }
    if (action === "update" && !existingRuleId) {
      const best = findBestExistingRuleForSuggest(existingRules, candidate);
      if (best) {
        existingRuleId = best.id;
      } else {
        action = "create";
      }
    }

    if (existingRuleId) {
      const existing = rulesById.get(existingRuleId);
      if (
        existing &&
        normalizePayeeMatchText(existing.payeeContains) === needle &&
        existing.category === category &&
        existing.flow === flow &&
        (existing.amountMin ?? null) === amountMin &&
        (existing.amountMax ?? null) === amountMax
      ) {
        continue;
      }
      if (action === "create") {
        action = "update";
      }
    } else if (isSuggestCandidateBlockedByConflicts(existingRules, candidate)) {
      continue;
    } else {
      const best = findBestExistingRuleForSuggest(existingRules, candidate);
      if (best) {
        action = "update";
        existingRuleId = best.id;
      }
    }

    const newHits =
      universe != null
        ? countUncoveredRuleMatches(candidate, universe, existingRules)
        : cluster.count;
    if (newHits < BUDGET_RULE_SUGGEST_MIN_NEW_HITS) continue;

    let confidence: BudgetRuleSuggestionConfidence =
      draft.confidence === "high" ||
      draft.confidence === "medium" ||
      draft.confidence === "low"
        ? draft.confidence
        : confidenceForCluster(cluster, needleScore);

    if (cluster.categoryConsistency < 0.85 && confidence === "high") {
      confidence = "medium";
    }
    if (needleScore < 0.45 && confidence === "high") {
      confidence = "medium";
    }
    if (cluster.count < 3 && confidence === "high") {
      confidence = "medium";
    }

    const rationale =
      draft.rationale?.trim().slice(0, 400) ||
      `${cluster.count} uncovered · ${cluster.dominantCategory}`;

    out.push({
      action,
      payeeContains: needle,
      amountMin,
      amountMax,
      category,
      flow,
      priority: draft.priority,
      rationale,
      matchPreviewCount: newHits,
      confidence,
      existingRuleId: action === "update" ? existingRuleId : undefined,
      clusterId: cluster.id,
      examplePayees: cluster.exampleTransactions
        .map((ex) => bankBookingHeadline(ex.payee) || ex.payee)
        .filter(Boolean)
        .slice(0, 2),
    });
  }

  return dedupeBudgetRuleSuggestionsByNeedleFlow(sortSuggestionsByQuality(out));
}

export function serializeClustersForGrokPrompt(
  clusters: readonly BudgetRuleSuggestCluster[],
  maxClusters = BUDGET_RULE_SUGGEST_MAX + 3,
): string {
  return clusters
    .filter((c) => !c.alreadyCovered)
    .slice(0, maxClusters)
    .map((c) => {
      const band =
        c.amountBand?.min != null || c.amountBand?.max != null
          ? `amountBand=${c.amountBand.min ?? ""}-${c.amountBand.max ?? ""}`
          : "amountBand=none";
      const examples = c.exampleTransactions
        .slice(0, 2)
        .map(
          (ex) =>
            `${redactIbanLikeTokens(bankBookingHeadline(ex.payee) || ex.payee).slice(0, 48)}@${ex.amount}${ex.category ? `/${ex.category}` : ""}`,
        )
        .join("; ");
      return [
        `id=${redactIbanLikeTokens(c.id)}`,
        `flow=${c.flow}`,
        `needle=${redactIbanLikeTokens(c.suggestedNeedle)}`,
        `core=${redactIbanLikeTokens(c.corePayee).slice(0, 48)}`,
        `count=${c.count}`,
        `uncovered=${c.count}`,
        `dates=${c.distinctDateCount}`,
        `totalEur=${c.totalAmount}`,
        `category=${c.dominantCategory}`,
        `consistency=${c.categoryConsistency.toFixed(2)}`,
        band,
        `examples=${examples}`,
      ].join("|");
    })
    .join("\n");
}

export function serializeRulesForGrokPrompt(
  rules: readonly BudgetRuleRow[],
  max = 40,
): string {
  if (rules.length === 0) return "(none)";
  return rules
    .slice(0, max)
    .map((r) => {
      const band =
        r.amountMin != null || r.amountMax != null
          ? `${r.amountMin ?? ""}-${r.amountMax ?? ""}`
          : "any";
      return `${r.id}|${redactIbanLikeTokens(r.payeeContains)}|${band}|${r.category}|${r.flow}|${r.priority}`;
    })
    .join("\n");
}
