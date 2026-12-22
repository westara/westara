/** Client-safe AI usage admin types and env parsing helpers. */

import { auditRowBilledCredits } from "@/lib/captain/ai/ai-monthly-credits-shared";
import {
  AI_USAGE_TASKS,
  type AiUsageTask,
  estimateAiUsageCredits,
} from "@/lib/captain/ai/ai-usage-shared";
import type { AiUsageTelemetryFields } from "@/lib/captain/ai/ai-usage-telemetry-shared";
import { parseAiUsageTelemetry } from "@/lib/captain/ai/ai-usage-telemetry-shared";
import type { XaiErrorKind } from "@/lib/captain/integrations/xai-integration-shared";

export type AiUsageMetadataParsed = {
  task: AiUsageTask;
  model: string;
  /**
   * Billed credits (UI label "billed credits") — same figure the KI credit
   * pool sums. Field name kept for report compatibility.
   */
  estimatedCredits: number;
  /** Model-based cost guess — telemetry only, never billed. */
  modelCostEstimateCredits: number;
  softFail: boolean;
  telemetry: AiUsageTelemetryFields;
};

export type AiUsageHouseholdRow = {
  householdId: string;
  householdName: string;
  planId: string | null;
  ownerUserId: string;
  messageCount: number;
  /** Billed credits. */
  estimatedCredits: number;
  /** Model cost estimate (telemetry, not billed). */
  modelCostEstimateCredits: number;
  byTask: Record<AiUsageTask, number>;
  byModel: Record<string, number>;
  lastActivityAt: string | null;
};

export type AiUsageDailyRow = {
  day: string;
  messages: number;
  estimatedCredits: number;
  failures: number;
};

export type AiUsageKeySourceCounts = {
  user: number;
  env: number;
  unknown: number;
};

export type AiUsagePlatformTotals = {
  households: number;
  messages: number;
  /** Billed credits. */
  estimatedCredits: number;
  /** Model cost estimate (telemetry, not billed). */
  modelCostEstimateCredits: number;
  failures: number;
  failureRate: number | null;
  unmappedMessages: number;
  byTask: Record<AiUsageTask, number>;
  byModel: Record<string, number>;
  failuresByTask: Record<AiUsageTask, number>;
  byErrorKind: Record<string, number>;
  byKeySource: AiUsageKeySourceCounts;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  avgLatencyMs: number | null;
  telemetrySampleCount: number;
  softFails: number;
};

export type AiUsageReport = {
  generatedAt: string;
  windowDays: number;
  platformGrokEnabled: boolean;
  totals: AiUsagePlatformTotals;
  dailyRollup: AiUsageDailyRow[];
  households: AiUsageHouseholdRow[];
};

export type AiFailureMetadataParsed = {
  task: AiUsageTask;
  model: string;
  errorKind: XaiErrorKind;
};

export function parseAdminUserIds(raw: string | null | undefined): Set<string> {
  if (!raw?.trim()) return new Set();
  return new Set(
    raw
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

export function isAiUsageAdminUser(
  userId: string,
  adminIds: Set<string>,
): boolean {
  return adminIds.has(userId);
}

function nonNegativeInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : undefined;
}

export function parseAiUsageMetadata(metadata: unknown): AiUsageMetadataParsed {
  if (!metadata || typeof metadata !== "object") {
    return {
      task: "chat",
      model: "unknown",
      estimatedCredits: 1,
      modelCostEstimateCredits: 1,
      softFail: false,
      telemetry: {},
    };
  }

  const record = metadata as Record<string, unknown>;
  const taskRaw = typeof record.task === "string" ? record.task : "chat";
  const task = AI_USAGE_TASKS.includes(taskRaw as AiUsageTask)
    ? (taskRaw as AiUsageTask)
    : "chat";
  const model =
    typeof record.model === "string" && record.model.trim()
      ? record.model.trim()
      : "unknown";
  // Same billed figure the monthly pool sums — never the model estimate.
  const estimatedCredits = auditRowBilledCredits(metadata);
  // Telemetry: new rows carry modelCostEstimateCredits; legacy rows stored
  // the model estimate as estimatedCredits; else recompute it.
  const modelCostEstimateCredits =
    nonNegativeInt(record.modelCostEstimateCredits) ??
    nonNegativeInt(record.estimatedCredits) ??
    estimateAiUsageCredits(task, model);

  return {
    task,
    model,
    estimatedCredits,
    modelCostEstimateCredits,
    softFail: record.softFail === true,
    telemetry: parseAiUsageTelemetry(metadata),
  };
}

export function emptyTaskCounts(): Record<AiUsageTask, number> {
  return {
    chat: 0,
    insights: 0,
    budget_intelligence: 0,
    stock_intelligence: 0,
    stock_pulse: 0,
    bank_csv: 0,
    budget_rules_suggest: 0,
    bank_ais_map_suggest: 0,
    instrument_isin_suggest: 0,
    overview_insights: 0,
    help_guide_ask: 0,
  };
}

const XAI_ERROR_KINDS: XaiErrorKind[] = [
  "no_key",
  "invalid_key",
  "no_credits",
  "forbidden",
  "rate_limit",
  "daily_cap",
  "monthly_cap",
  "monthly_limit",
  "monthly_limit_household",
  "plan_locked",
  "household_required",
  "byok_household_scope",
  "deprecated",
  "unknown",
];

export function parseAiFailureMetadata(
  metadata: unknown,
): AiFailureMetadataParsed {
  if (!metadata || typeof metadata !== "object") {
    return { task: "chat", model: "unknown", errorKind: "unknown" };
  }

  const record = metadata as Record<string, unknown>;
  const taskRaw = typeof record.task === "string" ? record.task : "chat";
  const task = AI_USAGE_TASKS.includes(taskRaw as AiUsageTask)
    ? (taskRaw as AiUsageTask)
    : "chat";
  const model =
    typeof record.model === "string" && record.model.trim()
      ? record.model.trim()
      : "unknown";
  const errorKindRaw =
    typeof record.errorKind === "string" ? record.errorKind : "unknown";
  const errorKind = XAI_ERROR_KINDS.includes(errorKindRaw as XaiErrorKind)
    ? (errorKindRaw as XaiErrorKind)
    : "unknown";

  return { task, model, errorKind };
}

export function emptyKeySourceCounts(): AiUsageKeySourceCounts {
  return { user: 0, env: 0, unknown: 0 };
}

export function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}
