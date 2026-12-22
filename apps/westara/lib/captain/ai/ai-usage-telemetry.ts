import "server-only";

import type { LanguageModelUsage } from "ai";

import type {
  AiChatFailureMetadata,
  AiChatUsageMetadata,
  AiTaskReservation,
} from "@/lib/captain/ai/ai-assistant";
import { recordAiChatUsage } from "@/lib/captain/ai/ai-assistant";
import { buildAiChatAuditMetadata } from "@/lib/captain/ai/ai-billing-shared";
import { classifyAiStreamError } from "@/lib/captain/ai/ai-stream-error";
import type { AiUsageTask } from "@/lib/captain/ai/ai-usage-shared";
import type { AiUsageRecordInput } from "@/lib/captain/ai/ai-usage-telemetry-shared";

export type AiUsageRecordParams = {
  task: AiUsageTask;
  model: string;
  startedAt: number;
  usage?: LanguageModelUsage;
  contextChars?: number;
  keySource?: "user" | "env";
  batchIndex?: number;
  batchCount?: number;
  /**
   * Default true: this row bills the checked task weight. Pass false for
   * extra per-call rows of one action (see createAiActionCharge) — 0 credits.
   */
  billed?: boolean;
};

export function buildAiUsageRecord(
  input: AiUsageRecordParams,
): AiChatUsageMetadata {
  const latencyMs = Math.max(0, Date.now() - input.startedAt);

  return {
    task: input.task,
    model: input.model,
    billed: input.billed ?? true,
    latencyMs,
    promptTokens: input.usage?.inputTokens,
    completionTokens: input.usage?.outputTokens,
    totalTokens: input.usage?.totalTokens,
    contextChars: input.contextChars,
    keySource: input.keySource,
    batchIndex: input.batchIndex,
    batchCount: input.batchCount,
  };
}

/** Usage row when Grok responded but structured output was empty or unusable. */
export function buildAiSoftFailUsageRecord(
  input: AiUsageRecordParams,
): AiChatUsageMetadata {
  return { ...buildAiUsageRecord(input), softFail: true };
}

export async function logAiSoftFailUsage(
  userId: string,
  input: AiUsageRecordParams,
  logTag: string,
  reservation?: AiTaskReservation,
): Promise<void> {
  const record = buildAiSoftFailUsageRecord(input);
  await (reservation
    ? reservation.recordUsage(record)
    : recordAiChatUsage(userId, record)
  ).catch((err) => {
    console.error(`[${logTag}] failed to record soft-fail usage`, err);
  });
}

/** Same `ai_chat` metadata shape {@link recordAiChatUsage} writes. */
export function toAuditMetadata(
  record: AiUsageRecordInput | AiChatUsageMetadata,
): Record<string, unknown> {
  return buildAiChatAuditMetadata(record);
}

export function buildAiFailureRecord(input: {
  task: AiUsageTask;
  model: string;
  error: unknown;
  keySource?: "user" | "env";
}): AiChatFailureMetadata {
  return {
    task: input.task,
    model: input.model,
    errorKind: classifyAiStreamError(input.error),
    keySource: input.keySource,
  };
}
