/**
 * P2 — Grok curation of Autopilot rule suggestions.
 *
 * Sends only uncovered Cluster[] (+ existing rules + category catalog).
 * Never dumps the full ledger. Falls back to null so callers keep local P0.
 * Omit a cluster to skip it — callers do not fill local back in.
 */

import { redactXaiOutbound } from "@/lib/captain/ai/ai-tools-redact-shared";
import "server-only";

import { generateText, Output } from "ai";
import { z } from "zod";
import {
  type AiTaskReservation,
  recordAiChatFailure,
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import {
  aiTaskMaxOutputTokens,
  reasoningEffortForTaskModel,
  resolveAiTaskModelId,
} from "@/lib/captain/ai/ai-task-registry";
import {
  buildAiFailureRecord,
  buildAiUsageRecord,
  logAiSoftFailUsage,
} from "@/lib/captain/ai/ai-usage-telemetry";
import {
  type Art9XaiOutboundContext,
  art9RuleSuggestClusterHitsMatcher,
  createArt9XaiOutboundMaskState,
  filterExistingRulesForXaiOutbound,
  formatOutboundCategoryListForXai,
} from "@/lib/captain/ai/art9-xai-outbound-shared";
import { skipHouseholdAutomaticAi } from "@/lib/captain/ai/household-ai-auto";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import {
  BUDGET_EXPENSE_CATEGORY_VALUES,
  BUDGET_INCOME_CATEGORY_VALUES,
} from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetCustomCategory } from "@/lib/captain/budget/budget-custom-categories-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import {
  BUDGET_RULE_SUGGEST_MAX,
  type BudgetRuleSuggestCluster,
  type BudgetRuleSuggestion,
  sanitizeGrokRuleSuggestions,
  serializeClustersForGrokPrompt,
  serializeRulesForGrokPrompt,
} from "@/lib/captain/budget/budget-rules-suggest-shared";
import { buildXaiProviderOptions } from "@/lib/captain/integrations/xai-integration-shared";
import { logger } from "@/lib/logger";

const TASK = "budget_rules_suggest" as const;

const suggestionDraftSchema = z.object({
  action: z.enum(["create", "update", "skip"]),
  payeeContains: z.string().min(2).max(64),
  amountMin: z
    .number()
    .finite()
    .positive()
    .max(99_999_999)
    .nullable()
    .optional(),
  amountMax: z
    .number()
    .finite()
    .positive()
    .max(99_999_999)
    .nullable()
    .optional(),
  category: z.string().min(1).max(128),
  flow: z.enum(["expense", "income"]),
  priority: z.number().int().min(1).max(9999).optional(),
  rationale: z.string().max(400),
  confidence: z.enum(["high", "medium", "low"]),
  existingRuleId: z.string().uuid().nullable().optional(),
  clusterId: z.string().min(1).max(128),
});

const grokOutputSchema = z.object({
  suggestions: z.array(suggestionDraftSchema).max(BUDGET_RULE_SUGGEST_MAX),
});

const SYSTEM_PROMPT = `You are Westara Autopilot rule curator for German households (EUR, SEPA bank descriptions).

Your job: propose a small set of durable categorization rules from compressed payee CLUSTERS — not raw transactions. Rules use substring match on payeeContains plus optional amountMin/amountMax.

## Principles (strict)
1. Only propose long-term useful rules. Skip one-offs and noisy mixed clusters.
2. Prefer distinctive needles over short/generic tokens. Good: "rewe", "netflix", "aldi sagt". Bad: "gmbh", "se", "ug", "de", "eur", pure numbers, 2-letter tokens.
3. Fixed/recurring amounts (rent, salary, Netflix, insurance, phone plan) → tight or exact amount bands (amountMin ≈ amountMax).
4. Variable spend (groceries, fuel, restaurants) → usually omit amount bands (null/null).
5. Respect existing rules: use action "update" + existingRuleId when refining an overlapping rule; never duplicate or shorten a working needle unless leftover uncovered variants need it.
6. Internal moves / card settlements / WERTPAPIERABRECHNUNG / Umbuchung / family SEPA between own listed accounts → category "Account transfer" (expense or income as given). Not real income, not Miscellaneous, not Asset Sale Proceeds.
7. Confidence "high" only when cluster is clean (high consistency, clear merchant, enough volume). Prefer "medium" otherwise. Use "low" rarely; prefer skip.
8. Output ONLY structured JSON matching the schema. Max ${BUDGET_RULE_SUGGEST_MAX} suggestions. Prefer fewer high-quality rules.
9. Rationale: short, factual (uncovered count · € total · category). Write rationale in the locale requested by the user prompt (en or de).
10. category must be from the provided catalog when possible. flow must match cluster flow. Never use Other / Miscellaneous.
11. clusterId must exactly match an input cluster id. Input clusters are uncovered gaps only — skip mixed, one-off, and payment-rail needles (paypal, adyen, klarna, visa).
12. When in doubt, skip — false-positive rules hurt more than missing ones. Omit a cluster rather than listing skip.

## Few-shot examples (German SEPA reality)

### Example A — clean subscription
Cluster: id=expense::netflix|needle=netflix|count=3|totalEur=53.97|category=Subscriptions|consistency=1.00|amountBand=17.99-17.99
→ create, payeeContains="netflix", amountMin=17.99, amountMax=17.99, category=Subscriptions, flow=expense, confidence=high
Rationale EN: "3 tx · €54 · 100% Subscriptions · fixed 17.99"

### Example B — noisy REWE groceries (variable amounts, SEPA tails)
Cluster: needle=rewe|core=REWE Markt München|count=8|totalEur=312|category=Groceries|consistency=1.00|amountBand=none
examples=REWE Markt München GmbH MREF:…@42.5/Groceries; REWE CITY@18.9/Groceries
→ create, payeeContains="rewe", amountMin=null, amountMax=null, category=Groceries, flow=expense, confidence=high
(Do NOT use "gmbh" or full SEPA string.)

### Example C — Aldi noisy thank-you line
Cluster: needle=aldi|examples=Aldi SAGT DANKE 4521@34.2/Groceries
→ create, payeeContains="aldi", amount bands null, Groceries, high/medium

### Example D — Shell/Aral fuel
Cluster: needle=shell|count=4|category=Transport|consistency=1.00|amountBand=none
→ create, payeeContains="shell", no amount band, Transport

### Example E — update existing wrong category
Existing: id=uuid-1|rewe|any|Restaurants|expense
Cluster: needle=rewe|category=Groceries|consistency=1.00|count=6
→ update, existingRuleId=uuid-1, payeeContains="rewe", category=Groceries, confidence=high
Rationale: "6 tx · update rewe Restaurants → Groceries"

### Example F — mixed / skip
Cluster: needle=amazon|count=5|category=Miscellaneous|consistency=0.40|examples=Amazon*Prime@8.99/Subscriptions; Amazon Marketplace@49/Home & Repairs
→ skip (or omit). Do not force a single rule over mixed categories.

### Example G — salary fixed amount
Cluster: flow=income|needle=gehalt|count=2|category=Salary — Full-time|consistency=1.00|amountBand=3200-3200
→ create, payeeContains="gehalt" (or employer brand if clearer in examples), amountMin=3200, amountMax=3200, income, high

### Example H — credit card settlement = transfer
Cluster: examples=VISA KARTENABRECHNUNG@1200/Account transfer|category=Account transfer
→ create, needle from brand token (e.g. "visa" only if distinctive enough — prefer "kartenabrechnung" if present), category=Account transfer, often exact amount optional.

### Example I — securities cash settlement = transfer
Cluster: examples=VR Bank … WERTPAPIERABRECHNUNG KAUF@9502.99/Account transfer|needle=wertpapierabrechnung
→ create, payeeContains="wertpapierabrechnung", category=Account transfer, no amount band. Do not use Miscellaneous or Asset Sale Proceeds.

Educational only. Output structured JSON.`;

function buildUserPrompt(input: {
  clusters: readonly BudgetRuleSuggestCluster[];
  existingRules: readonly BudgetRuleRow[];
  locale: "en" | "de";
  categories: string[];
}): string {
  const clusterBlock = serializeClustersForGrokPrompt(input.clusters);
  const rulesBlock = serializeRulesForGrokPrompt(input.existingRules);
  if (!clusterBlock.trim()) {
    return 'No uncovered clusters. Return {"suggestions":[]}.';
  }
  return [
    `Locale for rationale text: ${input.locale}`,
    `Allowed categories (prefer these exact labels): ${input.categories.join(", ")}`,
    "",
    "EXISTING_RULES (id|payeeContains|amountBand|category|flow|priority):",
    rulesBlock,
    "",
    "CLUSTERS (one per line — propose 0–12 create/update rules):",
    clusterBlock,
    "",
    "Return JSON: { suggestions: [...] }. Omit weak clusters. Use skip only if listing an id you reject; otherwise simply omit.",
  ].join("\n");
}

export type ProposeRulesWithGrokResult = {
  suggestions: BudgetRuleSuggestion[];
  modelId: string;
};

/**
 * One Grok call over compressed clusters. Returns null when unavailable/failed
 * so the caller can keep local P0 suggestions.
 */
export async function proposeRulesWithGrok(
  userId: string,
  clusters: readonly BudgetRuleSuggestCluster[],
  existingRules: readonly BudgetRuleRow[],
  options: {
    locale?: "en" | "de";
    customCategories?: readonly BudgetCustomCategory[];
    /**
     * Clusters/labels can include other people's data (another member, or
     * the actor's joint/partner accounts). Omitted = true (fail closed): the
     * member's own xAI key is then never used (P0).
     */
    includesOtherMembers?: boolean;
  } = {},
): Promise<ProposeRulesWithGrokResult | null> {
  const uncovered = clusters.filter(
    (c) => !c.alreadyCovered && !art9RuleSuggestClusterHitsMatcher(c),
  );
  if (uncovered.length === 0) return null;

  if (await skipHouseholdAutomaticAi(userId)) return null;

  const keyChoice = await resolveXaiKeyForScope(userId, {
    includesOtherMembers: options.includesOtherMembers ?? true,
  });
  if (keyChoice.kind === "none") return null;

  const reservation = await reserveAiTaskBudget(userId, TASK).catch(() => null);
  if (!reservation) return null;
  try {
    return await proposeRulesWithReservation(
      userId,
      uncovered,
      clusters,
      existingRules,
      options,
      reservation,
      keyChoice,
    );
  } finally {
    await reservation.release().catch(() => {});
  }
}

async function proposeRulesWithReservation(
  userId: string,
  uncovered: readonly BudgetRuleSuggestCluster[],
  clusters: readonly BudgetRuleSuggestCluster[],
  existingRules: readonly BudgetRuleRow[],
  options: {
    locale?: "en" | "de";
    customCategories?: readonly BudgetCustomCategory[];
  },
  reservation: AiTaskReservation,
  key: { kind: "user" | "env"; apiKey: string },
): Promise<ProposeRulesWithGrokResult | null> {
  const modelId = await resolveAiTaskModelId(userId, TASK);
  const reasoningEffort = reasoningEffortForTaskModel(modelId, TASK);
  const telemetryKeySource = key.kind;
  const locale = options.locale === "de" ? "de" : "en";
  const custom = options.customCategories ?? [];
  const art9Outbound: Art9XaiOutboundContext = {
    locale: locale === "de" ? "de" : "en",
    mode: "user_ask",
    latestUserMessage: "",
  };
  const art9MaskState = createArt9XaiOutboundMaskState();
  const categories = formatOutboundCategoryListForXai(
    [
      ...new Set([
        ...BUDGET_EXPENSE_CATEGORY_VALUES,
        ...BUDGET_INCOME_CATEGORY_VALUES,
        ...custom.map((c) => c.label),
      ]),
    ],
    art9Outbound,
    art9MaskState,
  );
  const rulesForPrompt = filterExistingRulesForXaiOutbound(existingRules);

  const prompt = buildUserPrompt({
    clusters: uncovered,
    existingRules: rulesForPrompt,
    locale,
    categories,
  });
  const startedAt = Date.now();

  try {
    const xai = createCaptainXaiProvider(key.apiKey);

    const providerOptions = buildXaiProviderOptions(modelId, reasoningEffort);
    const result = await generateText({
      model: xai(modelId),
      ...redactXaiOutbound({ system: SYSTEM_PROMPT, prompt }),
      output: Output.object({ schema: grokOutputSchema }),
      maxOutputTokens: aiTaskMaxOutputTokens(TASK),
      providerOptions,
    });

    const output = result.output;
    if (!output?.suggestions) {
      await logAiSoftFailUsage(
        userId,
        {
          task: TASK,
          model: modelId,
          startedAt,
          usage: result.usage,
          contextChars: prompt.length,
          keySource: telemetryKeySource,
        },
        "budget-rules-suggest",
        reservation,
      );
      return null;
    }

    await reservation.recordUsage(
      buildAiUsageRecord({
        task: TASK,
        model: modelId,
        startedAt,
        usage: result.usage,
        contextChars: prompt.length,
        keySource: telemetryKeySource,
      }),
    );

    const suggestions = sanitizeGrokRuleSuggestions(
      output.suggestions,
      clusters,
      existingRules,
      { customCategories: custom },
    );

    if (suggestions.length === 0) {
      logger.info("budget.rules.suggest_grok_empty_after_sanitize", {
        userId,
        draftCount: output.suggestions.length,
        clusterCount: uncovered.length,
      });
      return null;
    }

    logger.info("budget.rules.suggest_grok_ok", {
      userId,
      modelId,
      suggestionCount: suggestions.length,
      clusterCount: uncovered.length,
      contextChars: prompt.length,
    });

    return { suggestions, modelId };
  } catch (err) {
    logger.error("budget.rules.suggest_grok_failed", {
      userId,
      message: err instanceof Error ? err.message : "unknown",
    });
    await recordAiChatFailure(
      userId,
      buildAiFailureRecord({
        task: TASK,
        model: modelId,
        error: err,
        keySource: telemetryKeySource,
      }),
    ).catch((recordErr) => {
      logger.error("budget.rules.suggest_grok_record_failure", {
        message: recordErr instanceof Error ? recordErr.message : "unknown",
      });
    });
    return null;
  }
}
