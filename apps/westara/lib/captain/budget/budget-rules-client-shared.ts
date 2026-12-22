/** Client fetch helpers for budget categorization rules. */

import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import type { BudgetRulesAnalytics } from "@/lib/captain/budget/budget-rules-analytics-shared";
import type {
  BudgetRuleApplyChange,
  BudgetRuleApplyPlanItem,
} from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import type {
  BudgetRuleRow,
  BudgetRuleTestTransaction,
} from "@/lib/captain/budget/budget-rules-shared";
import type {
  BudgetRuleSuggestion,
  BudgetRuleSuggestPreviewTx,
  BudgetRulesCoverageStats,
} from "@/lib/captain/budget/budget-rules-suggest-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import type {
  BudgetRuleCreateInput,
  BudgetRulePatchInput,
  BudgetRulesAcceptSuggestionsInput,
  BudgetRulesApplyBulkInput,
  BudgetRulesSuggestInput,
  BudgetRuleTestInput,
  BudgetRuleUnusedRestoreInput,
} from "@/lib/validations";

/** RULE_DUPLICATE (409) — UI offers open / adopt category / cancel. */
export class BudgetRuleDuplicateError extends Error {
  readonly existingRuleId: string;
  readonly status = 409;
  readonly code = "RULE_DUPLICATE";

  constructor(existingRuleId: string, message?: string) {
    super(message ?? "A rule with this pattern already exists.");
    this.name = "BudgetRuleDuplicateError";
    this.existingRuleId = existingRuleId;
  }
}

export function budgetRuleDuplicateFromUnknown(
  err: unknown,
): BudgetRuleDuplicateError | null {
  if (err instanceof BudgetRuleDuplicateError) return err;
  if (err instanceof CaptainFetchError && err.code === "RULE_DUPLICATE") {
    const id = err.body?.existingRuleId;
    if (typeof id === "string" && id.length > 0) {
      return new BudgetRuleDuplicateError(id, err.message);
    }
  }
  return null;
}

function rulesErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof CaptainFetchError) return err.message || fallback;
  if (err instanceof Error) return err.message || fallback;
  return fallback;
}

function rethrowRulesClientError(err: unknown, fallback: string): never {
  const duplicate = budgetRuleDuplicateFromUnknown(err);
  if (duplicate) throw duplicate;
  throw new Error(rulesErrorMessage(err, fallback));
}

export async function fetchBudgetRulesAnalytics(filters?: {
  year?: number;
  month?: number;
  /** "recent": rolling last 90 days (Rules page status). */
  window?: "recent";
}): Promise<BudgetRulesAnalytics> {
  const params = new URLSearchParams();
  if (filters?.window) params.set("window", filters.window);
  if (filters?.year != null) params.set("year", String(filters.year));
  if (filters?.month != null) params.set("month", String(filters.month));
  const qs = params.toString();
  try {
    const data = await captainFetchJson<{ analytics?: BudgetRulesAnalytics }>(
      withHouseholdPersonQuery(
        `/api/budget/rules/analytics${qs ? `?${qs}` : ""}`,
      ),
      { cache: "no-store" },
    );
    if (!data.analytics) {
      throw new Error("Could not load rules analytics");
    }
    return data.analytics;
  } catch (err) {
    throw new Error(rulesErrorMessage(err, "Could not load rules analytics"));
  }
}

export async function fetchBudgetRules(
  person?: string | null,
): Promise<BudgetRuleRow[]> {
  try {
    const data = await captainFetchJson<{ rows?: BudgetRuleRow[] }>(
      withHouseholdPersonQuery("/api/budget/rules", person),
      { cache: "no-store" },
    );
    if (!data.rows) {
      throw new Error("Could not load budget rules.");
    }
    return data.rows;
  } catch (err) {
    throw new Error(rulesErrorMessage(err, "Could not load budget rules."));
  }
}

export async function createBudgetRuleClient(
  input: BudgetRuleCreateInput,
  person?: string | null,
): Promise<{
  row: BudgetRuleRow;
  duplicates: BudgetRuleRow[];
}> {
  try {
    const data = await captainFetchJson<{
      row?: BudgetRuleRow;
      duplicates?: BudgetRuleRow[];
    }>(withHouseholdPersonQuery("/api/budget/rules", person), {
      method: "POST",
      body: JSON.stringify(input),
    });
    if (!data.row) {
      throw new Error("Could not save rule");
    }
    return {
      row: data.row,
      duplicates: data.duplicates ?? [],
    };
  } catch (err) {
    rethrowRulesClientError(err, "Could not save rule");
  }
}

export async function restoreUnusedBudgetRuleClient(
  input: BudgetRuleUnusedRestoreInput,
): Promise<BudgetRuleRow> {
  try {
    const data = await captainFetchJson<{ row?: BudgetRuleRow }>(
      withHouseholdPersonQuery("/api/budget/rules/restore-unused"),
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
    if (!data.row) throw new Error("Could not restore rule");
    return data.row;
  } catch (err) {
    rethrowRulesClientError(err, "Could not restore rule");
  }
}

export async function deleteBudgetRuleClient(id: string): Promise<void> {
  try {
    await captainFetchJson(
      withHouseholdPersonQuery(`/api/budget/rules/${id}`),
      {
        method: "DELETE",
      },
    );
  } catch (err) {
    throw new Error(rulesErrorMessage(err, "Could not delete rule"));
  }
}

export async function patchBudgetRuleClient(
  id: string,
  patch: BudgetRulePatchInput,
): Promise<{
  row: BudgetRuleRow;
  duplicates: BudgetRuleRow[];
}> {
  try {
    const data = await captainFetchJson<{
      row?: BudgetRuleRow;
      duplicates?: BudgetRuleRow[];
    }>(withHouseholdPersonQuery(`/api/budget/rules/${id}`), {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    if (!data.row) {
      throw new Error("Could not update rule");
    }
    return {
      row: data.row,
      duplicates: data.duplicates ?? [],
    };
  } catch (err) {
    rethrowRulesClientError(err, "Could not update rule");
  }
}

export async function reorderBudgetRulesClient(
  orderedIds: string[],
): Promise<BudgetRuleRow[]> {
  try {
    const data = await captainFetchJson<{ rows?: BudgetRuleRow[] }>(
      withHouseholdPersonQuery("/api/budget/rules/reorder"),
      {
        method: "POST",
        body: JSON.stringify({ orderedIds }),
      },
    );
    if (!data.rows) {
      throw new Error("Could not reorder rules");
    }
    return data.rows;
  } catch (err) {
    throw new Error(rulesErrorMessage(err, "Could not reorder rules"));
  }
}

export async function testBudgetRuleClient(
  input: BudgetRuleTestInput,
): Promise<{
  matches: BudgetRuleTestTransaction[];
  totalChecked: number;
  totalMatched?: number;
}> {
  try {
    const data = await captainFetchJson<{
      matches?: BudgetRuleTestTransaction[];
      totalChecked?: number;
      totalMatched?: number;
    }>(withHouseholdPersonQuery("/api/budget/rules/test"), {
      method: "POST",
      body: JSON.stringify(input),
    });
    return {
      matches: data.matches ?? [],
      totalChecked: data.totalChecked ?? 0,
      totalMatched: data.totalMatched,
    };
  } catch (err) {
    throw new Error(rulesErrorMessage(err, "Could not test rule"));
  }
}

export async function applyBudgetRuleToPastClient(
  ruleId: string,
  options?: {
    transactionIds?: string[];
    person?: string | null;
    fromDate?: string;
    toDate?: string;
  },
): Promise<{
  updated: number;
  matched: number;
  changes: BudgetRuleApplyChange[];
}> {
  const body: {
    transactionIds?: string[];
    fromDate?: string;
    toDate?: string;
  } = {};
  if (options?.transactionIds != null && options.transactionIds.length > 0) {
    body.transactionIds = options.transactionIds;
  }
  if (options?.fromDate && options?.toDate) {
    body.fromDate = options.fromDate;
    body.toDate = options.toDate;
  }
  const hasBody = Object.keys(body).length > 0;
  try {
    const data = await captainFetchJson<{
      updated?: number;
      matched?: number;
      changes?: BudgetRuleApplyChange[];
    }>(
      withHouseholdPersonQuery(
        `/api/budget/rules/${ruleId}/apply`,
        options?.person,
      ),
      {
        method: "POST",
        ...(hasBody ? { body: JSON.stringify(body) } : {}),
      },
    );
    return {
      updated: data.updated ?? 0,
      matched: data.matched ?? 0,
      changes: data.changes ?? [],
    };
  } catch (err) {
    throw new Error(
      rulesErrorMessage(err, "Could not apply rule to existing transactions"),
    );
  }
}

export type ApplyBudgetRulesBulkClientResult = {
  updated: number;
  matched: number;
  skipped: number;
  byRule: { ruleId: string; count: number }[];
  proposed?: BudgetRuleApplyPlanItem[];
  totalProposed?: number;
  changes?: BudgetRuleApplyChange[];
};

export async function applyBudgetRulesBulkClient(
  input: BudgetRulesApplyBulkInput,
): Promise<ApplyBudgetRulesBulkClientResult> {
  try {
    const data = await captainFetchJson<{
      updated?: number;
      matched?: number;
      skipped?: number;
      byRule?: { ruleId: string; count: number }[];
      proposed?: BudgetRuleApplyPlanItem[];
      totalProposed?: number;
      changes?: BudgetRuleApplyChange[];
    }>(withHouseholdPersonQuery("/api/budget/rules/apply-bulk"), {
      method: "POST",
      body: JSON.stringify(input),
    });
    return {
      updated: data.updated ?? 0,
      matched: data.matched ?? 0,
      skipped: data.skipped ?? 0,
      byRule: data.byRule ?? [],
      proposed: data.proposed,
      totalProposed: data.totalProposed,
      changes: data.changes,
    };
  } catch (err) {
    throw new Error(
      rulesErrorMessage(err, "Could not apply rules to existing transactions"),
    );
  }
}

export type SuggestBudgetRulesClientResult = {
  suggestions: BudgetRuleSuggestion[];
  coverage: BudgetRulesCoverageStats;
  clusterCount: number;
  sourceTransactionCount: number;
  /** true when any Grok-refined suggestion is in the final set. */
  grokSuggestionsUsed: boolean;
  modelId?: string;
  previewTransactions: BudgetRuleSuggestPreviewTx[];
  rulesSnapshot: BudgetRuleRow[];
  portemonnaieAccountId: string | null;
};

export async function suggestBudgetRulesClient(
  input: BudgetRulesSuggestInput,
): Promise<SuggestBudgetRulesClientResult> {
  try {
    const data = await captainFetchJson<{
      suggestions?: BudgetRuleSuggestion[];
      coverage?: BudgetRulesCoverageStats;
      clusterCount?: number;
      sourceTransactionCount?: number;
      grokSuggestionsUsed?: boolean;
      modelId?: string;
      previewTransactions?: BudgetRuleSuggestPreviewTx[];
      rulesSnapshot?: BudgetRuleRow[];
      portemonnaieAccountId?: string | null;
    }>(withHouseholdPersonQuery("/api/budget/rules/suggest"), {
      method: "POST",
      body: JSON.stringify(input),
    });
    if (!data.suggestions || !data.coverage) {
      throw new Error("Could not suggest rules");
    }
    return {
      suggestions: data.suggestions,
      coverage: data.coverage,
      clusterCount: data.clusterCount ?? 0,
      sourceTransactionCount: data.sourceTransactionCount ?? 0,
      grokSuggestionsUsed: data.grokSuggestionsUsed === true,
      modelId: data.modelId,
      previewTransactions: data.previewTransactions ?? [],
      rulesSnapshot: data.rulesSnapshot ?? [],
      portemonnaieAccountId: data.portemonnaieAccountId ?? null,
    };
  } catch (err) {
    throw new Error(rulesErrorMessage(err, "Could not suggest rules"));
  }
}

export type AcceptBudgetRuleSuggestionsClientResult = {
  created: string[];
  updated: string[];
  skipped: number;
  applied: number;
  rules: BudgetRuleRow[];
};

export async function acceptBudgetRuleSuggestionsClient(
  input: BudgetRulesAcceptSuggestionsInput,
): Promise<AcceptBudgetRuleSuggestionsClientResult> {
  try {
    const data = await captainFetchJson<{
      created?: string[];
      updated?: string[];
      skipped?: number;
      applied?: number;
      rules?: BudgetRuleRow[];
    }>(withHouseholdPersonQuery("/api/budget/rules/accept-suggestions"), {
      method: "POST",
      body: JSON.stringify(input),
    });
    return {
      created: data.created ?? [],
      updated: data.updated ?? [],
      skipped: data.skipped ?? 0,
      applied: data.applied ?? 0,
      rules: data.rules ?? [],
    };
  } catch (err) {
    throw new Error(rulesErrorMessage(err, "Could not save suggested rules"));
  }
}
