/** Client-safe AI task registry — credits, feature gates, token budgets. */

import type { AiUsageTask } from "@/lib/captain/ai/ai-usage-shared";

export type AiTaskFeatureGate =
  | "ai_chat"
  | "ai_insights"
  | "budget_intelligence";

export type AiTaskConfig = {
  task: AiUsageTask;
  creditWeight: number;
  maxOutputTokens: number;
  featureGate: AiTaskFeatureGate;
};

const TASK_CONFIG: Record<AiUsageTask, AiTaskConfig> = {
  chat: {
    task: "chat",
    creditWeight: 1,
    maxOutputTokens: 2048,
    featureGate: "ai_chat",
  },
  insights: {
    task: "insights",
    creditWeight: 1,
    maxOutputTokens: 1200,
    featureGate: "ai_insights",
  },
  budget_intelligence: {
    task: "budget_intelligence",
    creditWeight: 2,
    maxOutputTokens: 2048,
    featureGate: "budget_intelligence",
  },
  stock_intelligence: {
    task: "stock_intelligence",
    creditWeight: 5,
    maxOutputTokens: 2048,
    featureGate: "ai_chat",
  },
  stock_pulse: {
    task: "stock_pulse",
    creditWeight: 1,
    maxOutputTokens: 800,
    featureGate: "ai_chat",
  },
  bank_csv: {
    task: "bank_csv",
    creditWeight: 3,
    maxOutputTokens: 4096,
    featureGate: "budget_intelligence",
  },
  /** Cheap cluster-only Autopilot rule refinement (P2). */
  budget_rules_suggest: {
    task: "budget_rules_suggest",
    creditWeight: 1,
    maxOutputTokens: 1600,
    featureGate: "budget_intelligence",
  },
  bank_ais_map_suggest: {
    task: "bank_ais_map_suggest",
    creditWeight: 1,
    maxOutputTokens: 800,
    featureGate: "budget_intelligence",
  },
  instrument_isin_suggest: {
    task: "instrument_isin_suggest",
    creditWeight: 1,
    maxOutputTokens: 400,
    featureGate: "ai_chat",
  },
  /**
   * Übersicht "Neu für dich" phrasing (P3). Automatic, so the user is never
   * charged: weight 0. Usage is still recorded for Ops cost.
   */
  overview_insights: {
    task: "overview_insights",
    creditWeight: 0,
    maxOutputTokens: 400,
    featureGate: "ai_insights",
  },
  /** Public guides only. Never billed. Ops still sees the platform-key row. */
  help_guide_ask: {
    task: "help_guide_ask",
    creditWeight: 0,
    maxOutputTokens: 500,
    featureGate: "ai_chat",
  },
};

export function getAiTaskConfig(task: AiUsageTask): AiTaskConfig {
  return TASK_CONFIG[task];
}

export function aiTaskCreditWeight(task: AiUsageTask): number {
  return TASK_CONFIG[task].creditWeight;
}

export function aiTaskMaxOutputTokens(task: AiUsageTask): number {
  return TASK_CONFIG[task].maxOutputTokens;
}

export function aiTaskFeatureGate(task: AiUsageTask): AiTaskFeatureGate {
  return TASK_CONFIG[task].featureGate;
}

/** Max transactions sent to Grok per bank CSV batch call. */
export const BANK_CSV_GROK_CHUNK_SIZE = 60;

/**
 * Soft cap on Grok batches per import. Remaining rows keep local/heuristic
 * categories so a large statement cannot chain-call for minutes.
 */
export const BANK_CSV_MAX_GROK_CHUNKS = 3;

/** Per-chunk wall time for Grok bank CSV categorization (ms). */
export const BANK_CSV_GROK_CHUNK_TIMEOUT_MS = 28_000;

/** Client overall budget for POST /api/analyze-csv (ms). */
export const BANK_CSV_ANALYZE_CLIENT_TIMEOUT_MS = 90_000;
