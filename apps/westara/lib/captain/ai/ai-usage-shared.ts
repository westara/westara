/** Client-safe AI usage task labels and model cost estimates (telemetry only, never billed). */

export const AI_USAGE_TASKS = [
  "chat",
  "insights",
  "budget_intelligence",
  "stock_intelligence",
  /** Lightweight watchlist pulse — never Heavy. */
  "stock_pulse",
  "bank_csv",
  /** Autopilot rule suggestions from compressed payee clusters (P2). */
  "budget_rules_suggest",
  /** Zuweisen leftover link suggestions — never overrides a unique local match. */
  "bank_ais_map_suggest",
  /** Missing ISIN suggest — catalog first, Grok last; captain must apply. */
  "instrument_isin_suggest",
  /** Übersicht facts phrased automatically (P3). 0 credits; Ops cost only. */
  "overview_insights",
  /** Hilfe & Lernen ask. 0 credits; Ops records platform-key spend. */
  "help_guide_ask",
] as const;

export type AiUsageTask = (typeof AI_USAGE_TASKS)[number];

const HEAVY_MODEL_MARKERS = [
  "grok-4-heavy",
  "multi-agent",
  "grok-4.5",
] as const;

function isHeavyModelId(modelId: string): boolean {
  const normalized = modelId.trim().toLowerCase();
  return HEAVY_MODEL_MARKERS.some((marker) => normalized.includes(marker));
}

/**
 * Rough model-based cost guess for telemetry (`modelCostEstimateCredits`).
 * NEVER used for billing — billing uses the fixed task weight
 * (`aiTaskCheckedCredits` in ai-billing-shared).
 */
export function estimateAiUsageCredits(
  task: AiUsageTask,
  modelId: string,
): number {
  const normalized = modelId.trim().toLowerCase();
  if (task === "stock_intelligence" || isHeavyModelId(normalized)) {
    return 5;
  }
  if (task === "budget_intelligence" || normalized === "grok-4.3") {
    return 2;
  }
  if (task === "bank_csv") {
    return 3;
  }
  if (task === "stock_pulse" || task === "budget_rules_suggest") {
    return 1;
  }
  if (task === "insights") {
    return 1;
  }
  return 1;
}
