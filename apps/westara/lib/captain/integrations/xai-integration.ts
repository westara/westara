import "server-only";

import { APICallError, generateText } from "ai";
import {
  getActiveConversation,
  getAiDailyUsage,
  getAiMonthlyUsageStatus,
  getEffectiveDeploymentXaiModelId,
  isXaiEnvConfigured,
  noXaiKeyMessage,
  requireXaiApiKey,
  resolveXaiKeySource,
  resolveXaiModelId,
} from "@/lib/captain/ai/ai-assistant";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import { isSaasGrokIncludedPlan } from "@/lib/captain/integrations/grok-plan-shared";
import type { XaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration-shared";
import {
  buildXaiProviderOptions,
  classifyXaiErrorMessage,
  isValidXaiApiKey,
  maskXaiApiKey,
  supportsXaiReasoningEffort,
  XAI_DAILY_MESSAGE_LIMIT,
  XAI_DEFAULT_MODEL_ID,
  type XaiConnectionTestResult,
  type XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";
import {
  getAiAutoInsightsOff,
  getXaiIntegrationSettings,
} from "@/lib/captain/profile/user-settings";
import { isSaaS, isSovereign } from "@/lib/deployment/mode";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";
import { policyPlatformGrokEnabled } from "@/lib/ops/platform-policy";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";

export async function getXaiIntegrationStatus(
  userId: string,
): Promise<XaiIntegrationStatus> {
  return withPlatformPolicy(async () => {
    const [
      settings,
      dailyUsed,
      conversation,
      keySource,
      entitlements,
      envModelId,
      modelId,
      monthly,
      autoInsightsOff,
    ] = await Promise.all([
      getXaiIntegrationSettings(userId),
      getAiDailyUsage(userId),
      getActiveConversation(userId),
      resolveXaiKeySource(userId),
      getEntitlementsForUser(userId),
      getEffectiveDeploymentXaiModelId(),
      resolveXaiModelId(userId),
      getAiMonthlyUsageStatus(userId).catch(() => null),
      // Display only: a read error shows the default. The gate reads the
      // flag itself and fails closed (`ai-auto-insights-gate.ts`).
      getAiAutoInsightsOff(userId).catch(() => false),
    ]);
    const configured = keySource !== "none";
    const planId = entitlements?.planId ?? null;
    const grokIncludedWithPlan = isSaasGrokIncludedPlan(
      planId,
      entitlements?.billingMode,
    );

    return {
      modelOverride: settings.modelOverride,
      useHeavyForTrading: settings.useHeavyForTrading,
      configured,
      keySource,
      apiKeyMasked:
        keySource === "user" ? maskXaiApiKey(settings.apiKey) : null,
      hasUserApiKey: Boolean(settings.apiKey),
      modelId,
      envModelId,
      // SaaS meters KI via monthly credits (see `monthly`); the 80/day cap
      // only applies to Sovereign / self-host. 0 = no daily cap to display.
      dailyLimit: isSaaS() ? 0 : XAI_DAILY_MESSAGE_LIMIT,
      dailyUsed,
      monthly,
      hasConversation: Boolean(conversation?.messages.length),
      conversationUpdatedAt: conversation?.updatedAt ?? null,
      planId,
      billingMode: entitlements?.billingMode ?? null,
      grokIncludedWithPlan,
      platformGrokEnabled: policyPlatformGrokEnabled(),
      autoInsightsOff,
    };
  });
}

export function isDeploymentXaiConfigured(): boolean {
  return isXaiEnvConfigured();
}

function classifyProviderError(error: unknown): {
  kind: XaiErrorKind;
  message: string;
} {
  if (error instanceof Error) {
    const kind = classifyXaiErrorMessage(error.message);
    return { kind, message: error.message };
  }
  if (APICallError.isInstance(error)) {
    const data = error.data as { code?: string; error?: string } | undefined;
    const raw =
      data?.error ??
      error.message ??
      `xAI API error (${error.statusCode ?? "unknown"})`;
    const kind =
      error.statusCode === 401
        ? "invalid_key"
        : error.statusCode === 403 && data?.code === "permission-denied"
          ? "no_credits"
          : error.statusCode === 403
            ? "forbidden"
            : classifyXaiErrorMessage(raw);
    return { kind, message: raw };
  }
  return { kind: "unknown", message: "Connection test failed" };
}

/** Ping xAI with a tiny completion — optional draft key before save. */
export async function testXaiConnection(
  userId: string,
  draftApiKey?: string | null,
): Promise<XaiConnectionTestResult> {
  if (isSovereign()) {
    return {
      ok: false,
      testedAt: new Date().toISOString(),
      modelId: XAI_DEFAULT_MODEL_ID,
      latencyMs: 0,
      replyPreview: null,
      errorKind: "no_key",
      error: noXaiKeyMessage(),
    };
  }
  const started = Date.now();
  const modelId = await resolveXaiModelId(userId);

  let apiKey: string;
  try {
    const trimmed = draftApiKey?.trim();
    if (trimmed) {
      if (!isValidXaiApiKey(trimmed)) {
        return {
          ok: false,
          testedAt: new Date().toISOString(),
          modelId,
          latencyMs: Date.now() - started,
          replyPreview: null,
          errorKind: "invalid_key",
          error: "Invalid xAI API key — must start with xai-",
        };
      }
      apiKey = trimmed;
    } else {
      apiKey = await requireXaiApiKey(userId);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "No API key";
    return {
      ok: false,
      testedAt: new Date().toISOString(),
      modelId,
      latencyMs: Date.now() - started,
      replyPreview: null,
      errorKind: classifyXaiErrorMessage(message),
      error: message,
    };
  }

  try {
    const xai = createCaptainXaiProvider(apiKey);
    const providerOptions = buildXaiProviderOptions(
      modelId,
      supportsXaiReasoningEffort(modelId) ? "low" : null,
    );
    const result = await generateText({
      model: xai(modelId),
      prompt: "Reply with exactly: Westara connection OK",
      maxOutputTokens: 24,
      providerOptions,
    });
    const preview = result.text.trim().slice(0, 120) || "OK";
    return {
      ok: true,
      testedAt: new Date().toISOString(),
      modelId,
      latencyMs: Date.now() - started,
      replyPreview: preview,
      errorKind: null,
      error: null,
    };
  } catch (err) {
    const { kind, message } = classifyProviderError(err);
    return {
      ok: false,
      testedAt: new Date().toISOString(),
      modelId,
      latencyMs: Date.now() - started,
      replyPreview: null,
      errorKind: kind,
      error: message,
    };
  }
}
