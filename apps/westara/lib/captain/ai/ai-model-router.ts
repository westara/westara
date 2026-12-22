import "server-only";

import type { IntelligenceTask } from "@/lib/captain/ai/ai-intelligence-shared";
import {
  isCodeOwnedFlagshipPin,
  normalizeXaiModelId,
  supportsXaiReasoningEffort,
  XAI_API_FAST_MODEL,
  XAI_API_FLAGSHIP_MODEL,
  XAI_API_HEAVY_MODEL,
  XAI_API_REASONING_MODEL,
  XAI_DEFAULT_MODEL_ID,
  type XaiIntegrationSettings,
  type XaiReasoningEffort,
} from "@/lib/captain/integrations/xai-integration-shared";
import {
  codeDefaultEffortForSlot,
  normalizeWithAliases,
  type PlatformAiRouting,
  resolvePlatformSlotModelId,
} from "@/lib/ops/platform-ai-routing-shared";

export type IntelligenceModelConfig = {
  /** Live xAI API model id (already normalized). */
  modelId: string;
  /**
   * Only set when the model accepts reasoningEffort (4.7 / 4.6 / 4.5 / multi-agent).
   * 4.20-*-reasoning always reasons and rejects this param; 4.3 has no effort API.
   * Omit = xAI defaults 4.7/4.6/4.5 to high — always pass a slot default.
   */
  reasoningEffort?: XaiReasoningEffort;
  label: string;
};

const BUDGET_MODEL = XAI_API_FLAGSHIP_MODEL;

function effortFor(
  modelId: string,
  slot: "budget_intelligence" | "stock_intelligence" | "stock_heavy",
): XaiReasoningEffort | undefined {
  return supportsXaiReasoningEffort(modelId)
    ? codeDefaultEffortForSlot(slot)
    : undefined;
}

export type IntelligenceModelContext = {
  platform?: PlatformAiRouting | null;
  envModel?: string | null;
};

/** Route intelligence tasks to current xAI catalog models (+ optional Ops platform overrides). */
export function resolveIntelligenceModel(
  task: IntelligenceTask,
  settings: Pick<
    XaiIntegrationSettings,
    "modelOverride" | "useHeavyForTrading"
  >,
  envModelOrCtx?: string | null | IntelligenceModelContext,
): IntelligenceModelConfig {
  const ctx: IntelligenceModelContext =
    envModelOrCtx && typeof envModelOrCtx === "object"
      ? envModelOrCtx
      : { envModel: envModelOrCtx ?? null };
  const platform = ctx.platform ?? null;
  const envModel = ctx.envModel ?? process.env.XAI_MODEL?.trim() ?? null;
  const aliases = platform?.aliases ?? {};

  if (task === "budget") {
    const platformBudget = platform?.models.budget_intelligence?.trim();
    if (platformBudget && isCodeOwnedFlagshipPin(platformBudget)) {
      return {
        modelId: BUDGET_MODEL,
        reasoningEffort: effortFor(BUDGET_MODEL, "budget_intelligence"),
        label: "Budget analyst",
      };
    }
    if (platformBudget) {
      const modelId = normalizeWithAliases(platformBudget, aliases);
      return {
        modelId,
        reasoningEffort: effortFor(modelId, "budget_intelligence"),
        label: "Budget analyst (platform)",
      };
    }

    const modelId = settings.modelOverride
      ? normalizeWithAliases(settings.modelOverride, aliases)
      : BUDGET_MODEL;
    // Never route budget to multi-agent heavy unless platform set it
    const resolved = modelId.includes("multi-agent")
      ? BUDGET_MODEL
      : modelId === normalizeXaiModelId("grok-4.20-non-reasoning")
        ? BUDGET_MODEL
        : modelId;
    return {
      modelId: resolved,
      reasoningEffort: effortFor(resolved, "budget_intelligence"),
      label: "Budget analyst",
    };
  }

  // Stock / War Room
  const heavy = settings.useHeavyForTrading === true;
  if (heavy) {
    const modelId = resolvePlatformSlotModelId(
      "stock_heavy",
      platform,
      envModel,
    );
    return {
      modelId,
      reasoningEffort: effortFor(modelId, "stock_heavy"),
      label: "Trading deep",
    };
  }

  if (settings.modelOverride) {
    const modelId = normalizeWithAliases(settings.modelOverride, aliases);
    return {
      modelId,
      reasoningEffort: effortFor(modelId, "stock_intelligence"),
      label: "Trading override",
    };
  }

  const modelId = resolvePlatformSlotModelId(
    "stock_intelligence",
    platform,
    envModel,
  );
  const stockPin = platform?.models.stock_intelligence?.trim() ?? "";
  return {
    modelId,
    reasoningEffort: effortFor(modelId, "stock_intelligence"),
    label:
      stockPin && !isCodeOwnedFlagshipPin(stockPin)
        ? "Trading standard (platform)"
        : "Trading standard",
  };
}

/** Fast pulse path — platform may re-point; never inherits Heavy toggle. */
export function resolveStockPulseModelId(
  settings: Pick<XaiIntegrationSettings, "modelOverride">,
  platform?: PlatformAiRouting | null,
  envModel?: string | null,
): string {
  const env = envModel ?? process.env.XAI_MODEL?.trim() ?? null;

  // Explicit platform pulse override wins (ops cost control).
  if (platform?.models.stock_pulse?.trim()) {
    return resolvePlatformSlotModelId("stock_pulse", platform, env);
  }

  if (settings.modelOverride) {
    const id = normalizeWithAliases(
      settings.modelOverride,
      platform?.aliases ?? {},
    );
    // Pulse is latency-sensitive — don't inherit Heavy / built-in reasoning.
    if (id.includes("multi-agent")) {
      return XAI_API_FAST_MODEL;
    }
    if (id.includes("reasoning") && !id.includes("non-reasoning")) {
      return XAI_API_FAST_MODEL;
    }
    return id;
  }

  return resolvePlatformSlotModelId("stock_pulse", platform, env);
}

export function resolveDeploymentModelId(
  platform?: PlatformAiRouting | null,
): string {
  return resolvePlatformSlotModelId(
    "default",
    platform,
    process.env.XAI_MODEL?.trim() || XAI_DEFAULT_MODEL_ID,
  );
}

/** Legacy constant access when platform routing is not loaded. */
export function resolveEnvOnlyDeploymentModelId(): string {
  return normalizeXaiModelId(
    process.env.XAI_MODEL?.trim() || XAI_DEFAULT_MODEL_ID,
  );
}

export { XAI_API_FAST_MODEL, XAI_API_HEAVY_MODEL, XAI_API_REASONING_MODEL };
