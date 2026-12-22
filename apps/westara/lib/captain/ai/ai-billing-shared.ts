/**
 * Client-safe KI credit billing rules.
 *
 * One user action is checked against the monthly (SaaS) or daily (non-SaaS)
 * limit with its fixed task weight from the task registry, and exactly that
 * weight is billed — once per action. The model-based
 * {@link estimateAiUsageCredits} figure is telemetry only and never billed.
 */

import { aiTaskCreditWeight } from "@/lib/captain/ai/ai-task-registry-shared";
import {
  type AiUsageTask,
  estimateAiUsageCredits,
} from "@/lib/captain/ai/ai-usage-shared";

/** Credits the limit check requires for one user action of `task`. */
export function aiTaskCheckedCredits(task: AiUsageTask): number {
  return aiTaskCreditWeight(task);
}

/**
 * Credits billed for one recorded usage row. `billed: false` marks an extra
 * per-call row (e.g. 2nd symbol / 2nd chunk) of an action that was already
 * billed — it carries 0 credits. Otherwise always the checked task weight.
 */
export function aiUsageBilledCredits(task: AiUsageTask, billed = true): number {
  return billed ? aiTaskCheckedCredits(task) : 0;
}

/**
 * One billed charge per user action for multi-call flows (stock symbols,
 * bank CSV chunks). The first recorded row (success or soft-fail) bills the
 * checked weight; every later row of the same action bills 0.
 */
export type AiActionCharge = {
  readonly task: AiUsageTask;
  readonly checkedCredits: number;
  /** True for the first call only — pass as `billed` on the usage record. */
  takeBilled(): boolean;
  readonly charged: boolean;
};

export function createAiActionCharge(task: AiUsageTask): AiActionCharge {
  let charged = false;
  return {
    task,
    checkedCredits: aiTaskCheckedCredits(task),
    takeBilled() {
      if (charged) return false;
      charged = true;
      return true;
    },
    get charged() {
      return charged;
    },
  };
}

export type AiChatAuditInput = {
  model?: string;
  task?: AiUsageTask;
  /** Default true. False = extra per-call row of an already billed action. */
  billed?: boolean;
  latencyMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  contextChars?: number;
  keySource?: "user" | "env";
  batchIndex?: number;
  batchCount?: number;
  softFail?: boolean;
};

/**
 * `audit_log.metadata` for an `ai_chat` row. `billedCredits` is the only
 * field the monthly/daily pool sums; `modelCostEstimateCredits` is telemetry.
 */
export function buildAiChatAuditMetadata(
  input?: AiChatAuditInput,
): Record<string, unknown> {
  const model = input?.model?.trim() || "unknown";
  const task = input?.task ?? "chat";

  const meta: Record<string, unknown> = {
    provider: "xai",
    model,
    task,
    billedCredits: aiUsageBilledCredits(task, input?.billed ?? true),
    /** Telemetry only (model-based cost guess) — NOT billed. */
    modelCostEstimateCredits: estimateAiUsageCredits(task, model),
  };
  if (input?.latencyMs != null) meta.latencyMs = input.latencyMs;
  if (input?.promptTokens != null) meta.promptTokens = input.promptTokens;
  if (input?.completionTokens != null)
    meta.completionTokens = input.completionTokens;
  if (input?.totalTokens != null) meta.totalTokens = input.totalTokens;
  if (input?.contextChars != null) meta.contextChars = input.contextChars;
  if (input?.keySource) meta.keySource = input.keySource;
  if (input?.batchIndex != null) meta.batchIndex = input.batchIndex;
  if (input?.batchCount != null) meta.batchCount = input.batchCount;
  if (input?.softFail) meta.softFail = true;
  return meta;
}
