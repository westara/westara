/** Client-safe AI credit sums from `ai_chat` audit rows. */

import { aiTaskCreditWeight } from "@/lib/captain/ai/ai-task-registry-shared";
import {
  AI_USAGE_TASKS,
  type AiUsageTask,
} from "@/lib/captain/ai/ai-usage-shared";

export type AiCreditAuditRow = { metadata: unknown };

function isAiUsageTask(value: unknown): value is AiUsageTask {
  return (
    typeof value === "string" &&
    (AI_USAGE_TASKS as readonly string[]).includes(value)
  );
}

/**
 * Billed credits of one `ai_chat` audit row. New rows carry `billedCredits`
 * (the checked task weight, or 0 for extra per-call rows of one action).
 * Legacy rows (before billedCredits) count the registry task weight of
 * `metadata.task`; rows without a known task count `fallbackPerRow` (1).
 * Legacy `estimatedCredits` (model-based, 2–5 per chat) and
 * `modelCostEstimateCredits` are telemetry and are never read here.
 */
export function auditRowBilledCredits(
  metadata: unknown,
  fallbackPerRow = 1,
): number {
  const meta = metadata as {
    billedCredits?: unknown;
    task?: unknown;
  } | null;
  const billed = meta?.billedCredits;
  if (typeof billed === "number" && Number.isFinite(billed) && billed >= 0) {
    return Math.round(billed);
  }
  const task = meta?.task;
  return isAiUsageTask(task) ? aiTaskCreditWeight(task) : fallbackPerRow;
}

/** Sum billed credits across `ai_chat` audit rows (monthly / daily pools). */
export function sumAuditCredits(
  rows: readonly AiCreditAuditRow[],
  fallbackPerRow = 1,
): number {
  return rows.reduce(
    (sum, row) => sum + auditRowBilledCredits(row.metadata, fallbackPerRow),
    0,
  );
}

export type AiMonthlyUsageScope = "household" | "user";

/** Monthly KI credit meter for UI (Solo per person, Family shared pool). */
export type AiMonthlyUsageStatus = {
  scope: AiMonthlyUsageScope;
  used: number;
  /** -1 = unlimited, 0 = not included. */
  limit: number;
  /** null when unlimited. */
  remaining: number | null;
  /** ISO — 1st of next month, 00:00 UTC. */
  resetsAt: string;
};

export function buildAiMonthlyUsageStatus(input: {
  scope: AiMonthlyUsageScope;
  used: number;
  limit: number;
  resetsAt: Date;
}): AiMonthlyUsageStatus {
  const unlimited = input.limit < 0;
  return {
    scope: input.scope,
    used: input.used,
    limit: input.limit,
    remaining: unlimited ? null : Math.max(0, input.limit - input.used),
    resetsAt: input.resetsAt.toISOString(),
  };
}

/** Reset date for KI credit copy, e.g. "1. Oktober 2026" / "October 1, 2026" (UTC). */
export function formatAiCreditsResetDate(
  resetsAt: Date | string,
  formatLocale: string,
): string {
  const date = typeof resetsAt === "string" ? new Date(resetsAt) : resetsAt;
  return new Intl.DateTimeFormat(formatLocale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
