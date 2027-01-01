"use client";

import type { NoBuiltInAiSource } from "@/components/captain/intelligence/no-built-in-ai-notice";
import { hasFeatureAccess } from "@/lib/entitlements/catalog-shared";
import { useAiAutoInsightsOffOptional } from "@/providers/ai-auto-insights-provider";
import { useOptionalDeploymentContext } from "@/providers/deployment-provider";

/** Safe outside DeploymentProvider (unit tests): true only on self-hosted installs. */
export function useIsSovereignOptional(): boolean {
  return useOptionalDeploymentContext()?.runtime.mode === "sovereign";
}

/**
 * Resolves the shared "no built-in AI" source on client views:
 * self-hosted > Free plan (no ai_chat entitlement) > No-AI opt-out.
 * Reads the user's automatic-AI-off setting from AiAutoInsightsProvider unless
 * explicitly overridden via options.autoInsightsOff.
 * Safe when rendered outside providers in unit tests.
 */
export function useNoBuiltInAiSource(options?: {
  autoInsightsOff?: boolean;
}): NoBuiltInAiSource | null {
  const ctx = useOptionalDeploymentContext();
  const contextAutoInsightsOff = useAiAutoInsightsOffOptional();
  if (ctx?.runtime.mode === "sovereign") return "self_hosted";
  if (ctx?.entitlements && !hasFeatureAccess(ctx.entitlements, "ai_chat")) {
    return "free";
  }
  if (options?.autoInsightsOff ?? contextAutoInsightsOff) return "no_ai";
  return null;
}
