import "server-only";

import {
  type IntelligenceModelConfig,
  resolveIntelligenceModel,
  resolveStockPulseModelId,
} from "@/lib/captain/ai/ai-model-router";
import {
  aiTaskMaxOutputTokens,
  getAiTaskConfig,
} from "@/lib/captain/ai/ai-task-registry-shared";
import type { AiUsageTask } from "@/lib/captain/ai/ai-usage-shared";
import {
  isCodeOwnedFlagshipPin,
  normalizeXaiModelId,
  supportsXaiReasoningEffort,
  XAI_API_FLAGSHIP_MODEL,
  XAI_DEFAULT_MODEL_ID,
} from "@/lib/captain/integrations/xai-integration-shared";
import { getXaiIntegrationSettings } from "@/lib/captain/profile/user-settings";
import { getPlatformAiRouting } from "@/lib/ops/platform-ai-routing";
import {
  codeDefaultEffortForSlot,
  normalizeWithAliases,
  type PlatformAiModelSlot,
  resolvePlatformSlotModelId,
} from "@/lib/ops/platform-ai-routing-shared";

export { aiTaskMaxOutputTokens, getAiTaskConfig };

export function aiTaskModelSlot(
  task: AiUsageTask,
  options?: { useHeavyForTrading?: boolean },
): PlatformAiModelSlot {
  switch (task) {
    case "insights":
      return "insights";
    case "budget_intelligence":
      return "budget_intelligence";
    case "bank_csv":
      return "bank_csv";
    case "budget_rules_suggest":
    case "bank_ais_map_suggest":
      return "budget_rules_suggest";
    case "stock_intelligence":
      return options?.useHeavyForTrading ? "stock_heavy" : "stock_intelligence";
    case "stock_pulse":
      return "stock_pulse";
    default:
      return "chat";
  }
}

export function reasoningEffortForTaskModel(
  modelId: string,
  task: AiUsageTask,
  options?: { useHeavyForTrading?: boolean },
): IntelligenceModelConfig["reasoningEffort"] {
  if (!supportsXaiReasoningEffort(modelId)) return undefined;
  return codeDefaultEffortForSlot(aiTaskModelSlot(task, options));
}

/** Route Grok models per task — platform Ops overrides + captain prefs. */
export async function resolveAiTaskModelId(
  userId: string,
  task: AiUsageTask,
  options?: { useHeavyForTrading?: boolean },
): Promise<string> {
  const [settings, platform] = await Promise.all([
    getXaiIntegrationSettings(userId),
    getPlatformAiRouting(),
  ]);
  const envModel = process.env.XAI_MODEL?.trim() || null;
  const ctx = { platform, envModel };

  if (task === "insights" || task === "overview_insights") {
    return resolvePlatformSlotModelId("insights", platform, envModel);
  }

  if (task === "budget_intelligence") {
    return resolveIntelligenceModel("budget", settings, ctx).modelId;
  }

  if (task === "bank_csv") {
    if (platform.models.bank_csv?.trim()) {
      return resolvePlatformSlotModelId("bank_csv", platform, envModel);
    }
    return resolveIntelligenceModel("budget", settings, ctx).modelId;
  }

  if (task === "budget_rules_suggest" || task === "bank_ais_map_suggest") {
    if (platform.models.budget_rules_suggest?.trim()) {
      return resolvePlatformSlotModelId(
        "budget_rules_suggest",
        platform,
        envModel,
      );
    }
    return resolveIntelligenceModel("budget", settings, ctx).modelId;
  }

  if (task === "stock_intelligence") {
    return resolveIntelligenceModel(
      "stock",
      {
        ...settings,
        useHeavyForTrading:
          options?.useHeavyForTrading ?? settings.useHeavyForTrading,
      },
      ctx,
    ).modelId;
  }

  if (task === "stock_pulse") {
    return resolveStockPulseModelId(settings, platform, envModel);
  }

  // chat (and any future light tasks)
  if (settings.modelOverride) {
    return normalizeWithAliases(settings.modelOverride, platform.aliases);
  }
  if (platform.models.chat?.trim() || platform.models.default?.trim()) {
    return resolvePlatformSlotModelId("chat", platform, envModel);
  }
  const raw = envModel || XAI_DEFAULT_MODEL_ID;
  if (isCodeOwnedFlagshipPin(raw)) return XAI_API_FLAGSHIP_MODEL;
  return normalizeXaiModelId(raw);
}

/** Model id + slot effort for generateText / streamText. */
export async function resolveAiTaskModel(
  userId: string,
  task: AiUsageTask,
  options?: { useHeavyForTrading?: boolean },
): Promise<IntelligenceModelConfig> {
  const modelId = await resolveAiTaskModelId(userId, task, options);
  return {
    modelId,
    reasoningEffort: reasoningEffortForTaskModel(modelId, task, options),
    label: task,
  };
}
