import "server-only";

import { and, inArray } from "drizzle-orm";
import { domainErrorCode } from "@/lib/api/domain-error-shared";
import { aiPersonFilterIncludesOtherPeople } from "@/lib/captain/ai/ai-key-scope";
import { loadDesignatedEurTin } from "@/lib/captain/budget/budget-cash-withdrawal";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { getBudgetCustomCategoriesForActor } from "@/lib/captain/budget/budget-custom-categories";
import {
  budgetRuleSuggestDedupeKey,
  findRuleConflicts,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import {
  applyBudgetRulesBulk,
  createBudgetRule,
  getBudgetRules,
  updateBudgetRule,
} from "@/lib/captain/budget/budget-rules";
import { logBudgetRulesAnalytics } from "@/lib/captain/budget/budget-rules-analytics";
import { budgetRulesAssistantOwnerId } from "@/lib/captain/budget/budget-rules-match-order-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import { proposeRulesWithGrok } from "@/lib/captain/budget/budget-rules-suggest-grok";
import {
  type BudgetRuleSuggestion,
  type BudgetRuleSuggestPreviewTx,
  type BudgetRuleSuggestTransaction,
  type BudgetRulesCoverageStats,
  budgetRulesSuggestCallsModel,
  buildClusters,
  buildSuggestPreviewSample,
  capTransactionsForSuggest,
  computeRulesCoverageStats,
  countUncoveredRuleMatches,
  filterSuggestionsWithAcceptableCategories,
  mergeGrokAndLocalSuggestions,
  proposeRulesLocal,
  toSuggestTransaction,
} from "@/lib/captain/budget/budget-rules-suggest-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import type { CaptainDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";
import type {
  BudgetRulesAcceptSuggestionsInput,
  BudgetRulesSuggestInput,
} from "@/lib/validations";

function mapTxRow(row: {
  id: string;
  date: string | Date;
  payee: string;
  bankPayee?: string | null;
  amount: string | number;
  flow: string;
  category: string;
  accountId?: string | null;
}): BudgetTransactionRow {
  const amount =
    typeof row.amount === "number" ? row.amount : Number(row.amount);
  return {
    id: row.id,
    date: String(row.date),
    payee: row.payee,
    bankPayee: row.bankPayee?.trim() ? row.bankPayee : null,
    amount: Number.isFinite(amount) ? amount : 0,
    flow: row.flow === "income" ? "income" : "expense",
    category: row.category,
    notes: null,
    accountId: row.accountId ?? null,
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  };
}

async function loadTransactionsByIds(
  db: CaptainDb,
  userIds: readonly string[],
  ids: string[],
): Promise<BudgetTransactionRow[]> {
  if (ids.length === 0 || userIds.length === 0) return [];
  const rows = await db
    .select({
      id: budgetTransactions.id,
      accountId: budgetTransactions.accountId,
      date: budgetTransactions.date,
      payee: budgetTransactions.payee,
      bankPayee: budgetTransactions.bankPayee,
      amount: budgetTransactions.amount,
      flow: budgetTransactions.flow,
      category: budgetTransactions.category,
    })
    .from(budgetTransactions)
    .where(
      and(
        ledgerUserIdPredicate(budgetTransactions.userId, userIds),
        inArray(budgetTransactions.id, ids),
      ),
    );
  return (await revealBudgetTransactionRows(rows)).map(mapTxRow);
}

function parseYearMonth(
  yearMonth: string | undefined,
): { year: number; month: number } | null {
  if (!yearMonth) return null;
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    month < 1 ||
    month > 12
  ) {
    return null;
  }
  return { year, month };
}

export type BudgetRulesSuggestResult = {
  suggestions: BudgetRuleSuggestion[];
  coverage: BudgetRulesCoverageStats;
  clusterCount: number;
  sourceTransactionCount: number;
  /** true when any Grok-refined suggestion is in the final set. */
  grokSuggestionsUsed: boolean;
  /** Model id when Grok contributed. */
  modelId?: string;
  /**
   * Capped sample for client live match recount + selection-aware coverage.
   * Payee/amount/flow/category only — no IDs or notes.
   */
  previewTransactions: BudgetRuleSuggestPreviewTx[];
  /** Rules snapshot for client coverage projection (same as server used). */
  rulesSnapshot: BudgetRuleRow[];
  /** Flagged Portemonnaie for the rule owner, when one exists. */
  portemonnaieAccountId: string | null;
};

function enrichMatchCounts(
  draft: BudgetRuleSuggestion[],
  universeTxs: BudgetRuleSuggestTransaction[],
  existingRules: BudgetRuleRow[],
): BudgetRuleSuggestion[] {
  return draft
    .map((s) => ({
      ...s,
      matchPreviewCount: countUncoveredRuleMatches(
        {
          payeeContains: s.payeeContains,
          amountMin: s.amountMin ?? null,
          amountMax: s.amountMax ?? null,
          category: s.category,
          flow: s.flow,
        },
        universeTxs,
        existingRules,
      ),
    }))
    .filter((s) => s.matchPreviewCount > 0);
}

/**
 * P0 local gap-first proposals + optional P2 Grok curation.
 * Free / no-key / budget-exhausted / another member in the set → local only.
 * A returned cluster may replace that local row. Omitted clusters stay.
 */
export async function suggestBudgetRules(
  actorUserId: string,
  input: BudgetRulesSuggestInput,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<BudgetRulesSuggestResult> {
  const [rules, customCategories] = await Promise.all([
    getBudgetRules(actorUserId, personFilter),
    getBudgetCustomCategoriesForActor(actorUserId, personFilter),
  ]);

  const period = parseYearMonth(input.yearMonth);
  let sourceRows: BudgetTransactionRow[];
  let matchUniverse: BudgetTransactionRow[];

  if (input.transactionIds != null && input.transactionIds.length > 0) {
    const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
    sourceRows =
      scope.filterUserIds.length === 0
        ? []
        : await withHouseholdLedgerDb(scope, (db) =>
            loadTransactionsByIds(
              db,
              scope.filterUserIds,
              input.transactionIds ?? [],
            ),
          );
    // Match preview against the person-filtered ledger (or period when scoped).
    matchUniverse =
      period != null
        ? await getBudgetTransactions(
            actorUserId,
            {
              year: period.year,
              month: period.month,
            },
            personFilter,
          )
        : await getBudgetTransactions(
            actorUserId,
            { unbounded: true },
            personFilter,
          );
    if (matchUniverse.length === 0) {
      matchUniverse = sourceRows;
    }
  } else if (period != null) {
    sourceRows = await getBudgetTransactions(
      actorUserId,
      {
        year: period.year,
        month: period.month,
      },
      personFilter,
    );
    matchUniverse = sourceRows;
  } else {
    // Full history for "Suggest from my transactions" — cap newest for speed
    const all = await getBudgetTransactions(
      actorUserId,
      { unbounded: true },
      personFilter,
    );
    sourceRows = capTransactionsForSuggest(all);
    matchUniverse = sourceRows;
  }

  // Import match universe without period can be large — keep sample bounded
  if (
    input.transactionIds != null &&
    input.transactionIds.length > 0 &&
    period == null &&
    matchUniverse.length > sourceRows.length
  ) {
    matchUniverse = capTransactionsForSuggest(matchUniverse);
  }

  const sourceTxs: BudgetRuleSuggestTransaction[] =
    sourceRows.map(toSuggestTransaction);
  const universeTxs: BudgetRuleSuggestTransaction[] =
    matchUniverse.map(toSuggestTransaction);

  const clusters = buildClusters(sourceTxs, rules);
  const localDraft = proposeRulesLocal(clusters, rules, {
    matchUniverse: universeTxs,
    customCategories,
  });

  let draft = localDraft;
  let grokSuggestionsUsed = false;
  let modelId: string | undefined;

  // One existing call. A multi-member set does not call the model.
  if (clusters.some((c) => !c.alreadyCovered)) {
    try {
      const includesOtherMembers = await aiPersonFilterIncludesOtherPeople(
        actorUserId,
        personFilter,
      );
      if (budgetRulesSuggestCallsModel(includesOtherMembers)) {
        const locale = await getUserLocale(actorUserId);
        const grok = await proposeRulesWithGrok(actorUserId, clusters, rules, {
          locale: locale === "de" ? "de" : "en",
          customCategories,
          includesOtherMembers: false,
        });
        if (grok && grok.suggestions.length > 0) {
          draft = mergeGrokAndLocalSuggestions(
            localDraft,
            grok.suggestions.map((s) => ({ ...s, origin: "grok" as const })),
            { existingRules: rules },
          );
          const grokClusterIds = new Set(
            grok.suggestions.map((s) => s.clusterId),
          );
          grokSuggestionsUsed = draft.some((s) =>
            grokClusterIds.has(s.clusterId),
          );
          modelId = grok.modelId;
          logger.info("budget.rules.suggest_hybrid", {
            userId: actorUserId,
            localCount: localDraft.length,
            grokCount: grok.suggestions.length,
            mergedCount: draft.length,
          });
        }
      }
    } catch (err) {
      logger.error("budget.rules.suggest_grok_unexpected", {
        userId: actorUserId,
        message: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  // Belt-and-suspenders: never surface categories that accept would reject.
  const suggestions = filterSuggestionsWithAcceptableCategories(
    enrichMatchCounts(draft, universeTxs, rules),
    customCategories,
  );
  const previewTransactions = buildSuggestPreviewSample(universeTxs);

  const coverage = computeRulesCoverageStats(
    sourceTxs,
    rules,
    suggestions.filter((s) => s.action !== "skip"),
  );

  await logBudgetRulesAnalytics("budget.rules.suggest_shown", {
    userId: actorUserId,
    source: input.source,
    suggestionCount: suggestions.length,
    grokSuggestionsUsed,
    sourceTransactionCount: sourceTxs.length,
    coveragePct: coverage.coveragePct,
    projectedCoveragePct: coverage.projectedCoveragePct,
  });

  const ownerId = budgetRulesAssistantOwnerId(actorUserId, personFilter);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const portemonnaieAccountId = scope.filterUserIds.includes(ownerId)
    ? await withHouseholdLedgerDb(scope, async (db) => {
        const tin = await loadDesignatedEurTin(db, ownerId);
        return tin?.id ?? null;
      })
    : null;

  return {
    suggestions,
    coverage,
    clusterCount: clusters.length,
    sourceTransactionCount: sourceTxs.length,
    grokSuggestionsUsed,
    modelId,
    previewTransactions,
    rulesSnapshot: rules,
    portemonnaieAccountId,
  };
}

export type BudgetRulesAcceptSuggestionsResult = {
  created: string[];
  updated: string[];
  skipped: number;
  applied: number;
  rules: Awaited<ReturnType<typeof getBudgetRules>>;
};

const ACCEPT_SKIPPABLE = new Set([
  "INVALID_CATEGORY",
  "INVALID_PAYEE",
  "INVALID_AMOUNT_RANGE",
  "RULE_DUPLICATE",
]);

/**
 * Persist accepted suggestions via existing CRUD; optionally apply to past txs.
 * Skips invalid rows so one junk category does not abort the whole batch.
 */
export async function acceptBudgetRuleSuggestions(
  actorUserId: string,
  input: BudgetRulesAcceptSuggestionsInput,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<BudgetRulesAcceptSuggestionsResult> {
  const created: string[] = [];
  const updated: string[] = [];
  let skipped = 0;
  const ruleIdsForApply: string[] = [];
  const seenNeedleFlow = new Set<string>();

  let freshRules = await getBudgetRules(actorUserId, personFilter);

  for (const suggestion of input.suggestions) {
    if (suggestion.action === "skip") {
      skipped += 1;
      continue;
    }

    const dedupeKey = budgetRuleSuggestDedupeKey(
      suggestion.payeeContains,
      suggestion.flow,
    );
    if (seenNeedleFlow.has(dedupeKey)) {
      skipped += 1;
      continue;
    }
    seenNeedleFlow.add(dedupeKey);

    try {
      if (suggestion.action === "update" && suggestion.existingRuleId) {
        const result = await updateBudgetRule(
          actorUserId,
          suggestion.existingRuleId,
          {
            payeeContains: suggestion.payeeContains,
            amountMin: suggestion.amountMin ?? null,
            amountMax: suggestion.amountMax ?? null,
            category: suggestion.category,
            flow: suggestion.flow,
            displayPayee: suggestion.displayPayee,
            destinationAccountId: suggestion.destinationAccountId,
            hostAccountIds: suggestion.hostAccountIds,
            ...(suggestion.priority != null
              ? { priority: suggestion.priority }
              : {}),
          },
          personFilter,
        );
        if (result?.row) {
          updated.push(result.row.id);
          ruleIdsForApply.push(result.row.id);
          freshRules = freshRules.map((row) =>
            row.id === result.row.id ? result.row : row,
          );
        } else {
          skipped += 1;
        }
        continue;
      }

      const candidate = {
        payeeContains: suggestion.payeeContains,
        amountMin: suggestion.amountMin ?? null,
        amountMax: suggestion.amountMax ?? null,
        category: suggestion.category,
        flow: suggestion.flow,
      };
      const exact = findRuleConflicts(freshRules, candidate).exact[0];
      if (exact) {
        skipped += 1;
        ruleIdsForApply.push(exact.id);
        continue;
      }

      // create (or update without id → create)
      const result = await createBudgetRule(
        actorUserId,
        {
          payeeContains: suggestion.payeeContains,
          amountMin: suggestion.amountMin ?? null,
          amountMax: suggestion.amountMax ?? null,
          category: suggestion.category,
          flow: suggestion.flow,
          displayPayee: suggestion.displayPayee,
          destinationAccountId: suggestion.destinationAccountId,
          hostAccountIds: suggestion.hostAccountIds,
          ...(suggestion.priority != null
            ? { priority: suggestion.priority }
            : {}),
          source: "suggestion",
          onConflict: "use_existing",
        },
        personFilter,
      );
      const alreadyExisted = freshRules.some((row) => row.id === result.row.id);
      if (alreadyExisted) {
        skipped += 1;
      } else {
        created.push(result.row.id);
        freshRules = [...freshRules, result.row];
      }
      ruleIdsForApply.push(result.row.id);
    } catch (err) {
      const code = domainErrorCode(err) ?? "unknown";
      if (ACCEPT_SKIPPABLE.has(code)) {
        skipped += 1;
        logger.warn("budget.rules.accept_suggestion_skipped", {
          userId: actorUserId,
          reason: code,
          payeeContains: suggestion.payeeContains,
          category: suggestion.category,
        });
        continue;
      }
      throw err;
    }
  }

  let applied = 0;
  const pastRuleIds = ruleIdsForApply.filter((id) => {
    const row = freshRules.find((rule) => rule.id === id);
    return !row || !isCashWithdrawalRuleNeedle(row.payeeContains);
  });
  if (input.applyToPast && pastRuleIds.length > 0) {
    const bulk = await applyBudgetRulesBulk(
      actorUserId,
      {
        ruleIds: pastRuleIds,
        transactionIds: input.sourceTransactionIds,
        dryRun: false,
      },
      personFilter,
    );
    applied = bulk.updated;
  }

  const rules = await getBudgetRules(actorUserId, personFilter);

  await logBudgetRulesAnalytics("budget.rules.suggest_accepted", {
    userId: actorUserId,
    selectedCount: input.suggestions.length,
    createdCount: created.length,
    updatedCount: updated.length,
    appliedCount: applied,
  });

  return { created, updated, skipped, applied, rules };
}
