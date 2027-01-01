import "server-only";

import { generateText, Output } from "ai";
import { z } from "zod";
import {
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import {
  aiTaskMaxOutputTokens,
  reasoningEffortForTaskModel,
  resolveAiTaskModelId,
} from "@/lib/captain/ai/ai-task-registry";
import { BANK_CSV_GROK_CHUNK_TIMEOUT_MS } from "@/lib/captain/ai/ai-task-registry-shared";
import { buildAiUsageRecord } from "@/lib/captain/ai/ai-usage-telemetry";
import { art9MatcherHitsPayee } from "@/lib/captain/ai/art9-xai-outbound-shared";
import { uniqueLocalCategoryForPayee } from "@/lib/captain/ai/bank-csv-analysis-shared";
import { skipAutomaticGrok } from "@/lib/captain/ai/skip-automatic-grok";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import {
  BUDGET_EXPENSE_CATEGORY_VALUES,
  UNCATEGORIZED_BUDGET_CATEGORY,
} from "@/lib/captain/budget/budget-categories-shared";
import { getBudgetCustomCategoriesForActor } from "@/lib/captain/budget/budget-custom-categories";
import {
  type AmazonReceiptItem,
  amazonReceiptCategoryFromDepartment,
} from "@/lib/captain/budget/budget-receipt-amazon-shared";
import {
  amazonReceiptItemsInWindow,
  amazonReceiptLeftoverPromptRows,
} from "@/lib/captain/budget/budget-receipt-match-shared";
import { getBudgetRules } from "@/lib/captain/budget/budget-rules";
import {
  applyBudgetRulesToCategory,
  type BudgetRuleRow,
} from "@/lib/captain/budget/budget-rules-shared";
import { buildXaiProviderOptions } from "@/lib/captain/integrations/xai-integration-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

const leftoverRowSchema = z.object({
  id: z.string(),
  category: z.string().max(80),
});

const leftoverOutputSchema = z.object({
  rows: z.array(leftoverRowSchema).min(1).max(80),
});

const MAX_LEFTOVER_GROK = 80;

function localTitleCategory(
  item: AmazonReceiptItem,
  rules: BudgetRuleRow[],
): string {
  const fromDepartment = amazonReceiptCategoryFromDepartment(item.department);
  if (fromDepartment) return fromDepartment;
  const unique = uniqueLocalCategoryForPayee(item.title, "expense");
  if (unique) return unique;
  return applyBudgetRulesToCategory(rules, {
    payee: item.title,
    amount: item.totalOwed,
    flow: "expense",
    category: UNCATEGORIZED_BUDGET_CATEGORY,
  }).category;
}

async function grokLeftoverTitles(
  userId: string,
  leftovers: readonly AmazonReceiptItem[],
  categories: readonly string[],
  /** Categories include another member's custom labels (person chip). */
  includesOtherMembers: boolean,
  personFilter: HouseholdPersonFilter,
): Promise<Map<string, string>> {
  const assigned = new Map<string, string>();
  if (leftovers.length === 0) return assigned;
  // The category labels belong to the people in the chip, so every member in
  // that view counts for the opt-out, not only the actor.
  if (
    await skipAutomaticGrok({
      actorUserId: userId,
      includesOtherMembers: true,
      personFilter,
    })
  ) {
    return assigned;
  }
  const keyChoice = await resolveXaiKeyForScope(userId, {
    includesOtherMembers,
  });
  if (keyChoice.kind === "none") return assigned;
  const reservation = await reserveAiTaskBudget(userId, "bank_csv").catch(
    () => null,
  );
  if (!reservation) return assigned;
  const batch = leftovers
    .filter((item) => !art9MatcherHitsPayee(item.title))
    .slice(0, MAX_LEFTOVER_GROK);
  const promptRows = amazonReceiptLeftoverPromptRows(batch);
  const hashByPrompt = new Map(
    promptRows.map((row) => [row.promptId, row.sourceHash]),
  );
  const lines = promptRows
    .map((row, index) => {
      const item = batch[index];
      if (!item) return null;
      return `${row.promptId}\t${item.title.slice(0, 80)}|${item.totalOwed.toFixed(2)}`;
    })
    .filter((line): line is string => line != null)
    .join("\n");
  const prompt = `Categorize leftover Amazon order titles. Input is redacted id L1…Ln, then title|amount. No addresses, order ids, or ASINs.\nAllowed categories: ${categories.join(", ")}\n\n${lines}`;
  try {
    const modelId = await resolveAiTaskModelId(userId, "bank_csv");
    const reasoningEffort = reasoningEffortForTaskModel(modelId, "bank_csv");
    const xai = createCaptainXaiProvider(keyChoice.apiKey);
    const startedAt = Date.now();
    const result = await generateText({
      model: xai(modelId),
      system:
        "Map leftover Amazon titles to household expense categories. Structured JSON only. Never invent Amazon or Split as a category.",
      prompt,
      output: Output.object({ schema: leftoverOutputSchema }),
      maxOutputTokens: aiTaskMaxOutputTokens("bank_csv"),
      abortSignal: AbortSignal.timeout(BANK_CSV_GROK_CHUNK_TIMEOUT_MS),
      maxRetries: 0,
      providerOptions: buildXaiProviderOptions(modelId, reasoningEffort),
    });
    const allowed = new Set(categories);
    for (const row of result.output?.rows ?? []) {
      const sourceHash = hashByPrompt.get(row.id);
      if (sourceHash && allowed.has(row.category)) {
        assigned.set(sourceHash, row.category);
      }
    }
    await reservation.recordUsage(
      buildAiUsageRecord({
        task: "bank_csv",
        model: modelId,
        startedAt,
        usage: result.usage,
        contextChars: prompt.length,
        keySource: keyChoice.kind,
      }),
    );
  } catch (error) {
    logger.warn("budget.receipt.leftover_grok_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  } finally {
    await reservation.release().catch(() => {});
  }
  return assigned;
}

/** Department first, then local unique + rules, then leftover Grok title|amount. */
export async function categorizeAmazonReceiptTitles(
  actorUserId: string,
  items: readonly AmazonReceiptItem[],
  personFilter: HouseholdPersonFilter,
  leftoverWindow?: { start: string; end: string } | null,
): Promise<Map<string, string>> {
  const [rules, custom] = await Promise.all([
    getBudgetRules(actorUserId, personFilter),
    getBudgetCustomCategoriesForActor(actorUserId, personFilter),
  ]);
  const byHash = new Map<string, string>();
  const leftovers: AmazonReceiptItem[] = [];
  for (const item of items) {
    const category = localTitleCategory(item, rules);
    if (category === UNCATEGORIZED_BUDGET_CATEGORY) {
      leftovers.push(item);
    } else {
      byHash.set(item.sourceHash, category);
    }
  }
  const grokInput =
    leftoverWindow && leftovers.length > 0
      ? amazonReceiptItemsInWindow(leftovers, leftoverWindow)
      : leftovers;
  // Prompt = the actor's own upload + category labels. Labels belong to the
  // person in the chip, so another member's chip keeps BYOK out (P0).
  const grok = await grokLeftoverTitles(
    actorUserId,
    grokInput,
    [
      ...new Set([
        ...BUDGET_EXPENSE_CATEGORY_VALUES,
        ...custom.map((row) => row.label),
      ]),
    ],
    personFilter.kind === "person" && personFilter.userId !== actorUserId,
    personFilter,
  );
  for (const item of leftovers) {
    byHash.set(
      item.sourceHash,
      grok.get(item.sourceHash) ?? UNCATEGORIZED_BUDGET_CATEGORY,
    );
  }
  return byHash;
}
