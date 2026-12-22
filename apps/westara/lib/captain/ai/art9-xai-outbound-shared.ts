/**
 * Legal L-49: Art. 9 handling for xAI payloads outside Ask.
 * Mask or exclude only in outbound prompts — never mutate stored data.
 */

import {
  isArt9ExcludedCategory,
  matchesArt9CustomLabel,
} from "@/lib/captain/ai/art9-exclusions-shared";
import {
  type AskArt9ModelMaskState,
  buildAskArt9ModelMaskContext,
  createAskArt9ModelMaskState,
  isArt9CategoryRevealedToModel,
  isArt9PayeeRevealedToModel,
  protectedCategoryLabel,
} from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { UNCATEGORIZED_BUDGET_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetRuleSuggestCluster } from "@/lib/captain/budget/budget-rules-suggest-engine-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type Art9XaiOutboundMode = "automatic" | "user_ask";

export function buildArt9XaiOutboundForInsights(
  locale: CaptainLocale,
  input: {
    forceRefresh?: boolean;
    focusCategory?: string | null;
  },
): Art9XaiOutboundContext {
  const focus = input.focusCategory?.trim() ?? "";
  const userTriggered = input.forceRefresh === true || focus.length > 0;
  return {
    locale,
    mode: userTriggered ? "user_ask" : "automatic",
    latestUserMessage: focus,
  };
}

export function buildArt9XaiOutboundForBudgetIntelligence(
  locale: CaptainLocale,
): Art9XaiOutboundContext {
  return {
    locale,
    mode: "user_ask",
    /**
     * L-49: pasted CSV is masked outbound (categories + matcher-hit payees) and
     * must not act as a category/payee reveal source.
     */
    latestUserMessage: "",
  };
}

export type Art9XaiOutboundContext = {
  locale: CaptainLocale;
  mode: Art9XaiOutboundMode;
  /** User-ask reveal gate (L-48): whole-word category / payee naming. */
  latestUserMessage: string;
};

export function createArt9XaiOutboundMaskState(): AskArt9ModelMaskState {
  return createAskArt9ModelMaskState();
}

function askMaskCtx(ctx: Art9XaiOutboundContext) {
  return buildAskArt9ModelMaskContext({
    locale: ctx.locale,
    latestUserMessage: ctx.latestUserMessage,
    explainContext: null,
  });
}

function placeholder(
  tokenKey: string,
  ctx: Art9XaiOutboundContext,
  state: AskArt9ModelMaskState,
): string {
  let index = state.indexByToken.get(tokenKey);
  if (index == null) {
    index = state.indexByToken.size + 1;
    state.indexByToken.set(tokenKey, index);
  }
  return `${protectedCategoryLabel(ctx.locale)} ${index}`;
}

export function art9MatcherHitsCategory(category: string): boolean {
  return isArt9ExcludedCategory(category);
}

export function art9MatcherHitsPayee(payee: string): boolean {
  return matchesArt9CustomLabel(payee);
}

export function art9MatcherHitsDescription(description: string): boolean {
  return matchesArt9CustomLabel(description);
}

export function art9MatcherHitsTx(input: {
  category: string;
  payee?: string;
  description?: string;
}): boolean {
  if (art9MatcherHitsCategory(input.category)) return true;
  if (input.payee && art9MatcherHitsPayee(input.payee)) return true;
  if (input.description && art9MatcherHitsDescription(input.description)) {
    return true;
  }
  return false;
}

export function filterExistingRulesForXaiOutbound<
  T extends { category: string; payeeContains: string },
>(rules: readonly T[]): T[] {
  return rules.filter(
    (rule) =>
      !art9MatcherHitsCategory(rule.category) &&
      !art9MatcherHitsPayee(rule.payeeContains),
  );
}

/**
 * Outbound category catalog for Grok: drop Art. 9 built-ins and matcher-hit
 * custom labels instead of offering placeholders (placeholders must never be
 * valid model outputs that round-trip into saves).
 */
export function formatOutboundCategoryListForXai(
  categories: readonly string[],
  _ctx?: Art9XaiOutboundContext,
  _state?: AskArt9ModelMaskState,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const category of categories) {
    const trimmed = category.trim();
    if (!trimmed) continue;
    if (isArt9ExcludedCategory(trimmed)) continue;
    if (matchesArt9CustomLabel(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function art9RuleSuggestClusterHitsMatcher(
  cluster: BudgetRuleSuggestCluster,
): boolean {
  if (art9MatcherHitsCategory(cluster.dominantCategory)) return true;
  if (art9MatcherHitsPayee(cluster.corePayee)) return true;
  if (art9MatcherHitsPayee(cluster.suggestedNeedle)) return true;
  for (const ex of cluster.exampleTransactions ?? []) {
    if (art9MatcherHitsPayee(ex.payee)) return true;
    if (ex.category && art9MatcherHitsCategory(ex.category)) return true;
  }
  return false;
}

/** Drop matcher-hit rows from automatic insight tx payloads (amounts stay in rollups). */
export function filterBudgetInsightsTxsForXaiOutbound<
  T extends { category: string; payee: string },
>(txs: readonly T[], mode: Art9XaiOutboundMode): T[] {
  if (mode !== "automatic") return [...txs];
  return txs.filter((tx) => !art9MatcherHitsTx(tx));
}

/** Automatic Übersicht insights: notable category swings must not name Art. 9 categories. */
export function filterInsightCategoryBreakdownForXaiOutbound<
  T extends { category: string },
>(rows: readonly T[], ctx: Art9XaiOutboundContext | undefined): T[] {
  return rows.filter((c) =>
    ctx?.mode === "automatic" ? !art9MatcherHitsCategory(c.category) : true,
  );
}

export function maskCategoryForXaiOutbound(
  category: string,
  ctx: Art9XaiOutboundContext,
  state: AskArt9ModelMaskState,
): string {
  const trimmed = category.trim();
  if (!trimmed || !isArt9ExcludedCategory(trimmed)) return category;
  const askCtx = askMaskCtx(ctx);
  if (
    ctx.mode === "user_ask" &&
    isArt9CategoryRevealedToModel(trimmed, askCtx)
  ) {
    return category;
  }
  return placeholder(`category:${trimmed}`, ctx, state);
}

export function maskPayeeForXaiOutbound(
  payee: string,
  ctx: Art9XaiOutboundContext,
  state: AskArt9ModelMaskState,
): string {
  if (!matchesArt9CustomLabel(payee)) return payee;
  const askCtx = askMaskCtx(ctx);
  if (ctx.mode === "user_ask" && isArt9PayeeRevealedToModel(payee, askCtx)) {
    return payee;
  }
  return placeholder(`payee:${payee.trim()}`, ctx, state);
}

export const BANK_CSV_XAI_SAMPLE_ROW_CAP = 3;

export function partitionBankCsvTransactionsForXai<
  T extends { description: string; category?: string },
>(transactions: readonly T[]): { forGrok: T[]; excluded: T[] } {
  const forGrok: T[] = [];
  const excluded: T[] = [];
  for (const tx of transactions) {
    const category = tx.category ?? UNCATEGORIZED_BUDGET_CATEGORY;
    if (
      art9MatcherHitsTx({
        category,
        description: tx.description,
      })
    ) {
      excluded.push(tx);
    } else {
      forGrok.push(tx);
    }
  }
  return { forGrok, excluded };
}

/** Non–Art. 9 sample rows for format hints (never matcher-hit). */
export function pickBankCsvPromptSampleRows<
  T extends { description: string; category?: string },
>(transactions: readonly T[], cap = BANK_CSV_XAI_SAMPLE_ROW_CAP): T[] {
  const safe = transactions.filter(
    (tx) =>
      !art9MatcherHitsTx({
        category: tx.category ?? UNCATEGORIZED_BUDGET_CATEGORY,
        description: tx.description,
      }),
  );
  return safe.slice(0, Math.max(0, cap));
}
