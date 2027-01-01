/** Client-safe Grok plan inclusion copy and helpers. */

import type { PlanId } from "@/lib/entitlements/catalog-shared";

export const GROK_INCLUDED_PLAN_IDS = ["saas_pro", "saas_family"] as const;

export type GrokIncludedPlanId = (typeof GROK_INCLUDED_PLAN_IDS)[number];

export function isGrokIncludedPlan(
  planId: PlanId | null | undefined,
  billingMode?: string | null,
): boolean {
  if (billingMode === "trial") return true;
  return (
    planId === "saas_pro" ||
    planId === "saas_family" ||
    planId === "sovereign_full" ||
    planId === "sovereign_supporter"
  );
}

/** SaaS Solo trial / Solo / Family — Grok without BYOK. */
export function isSaasGrokIncludedPlan(
  planId: PlanId | null | undefined,
  billingMode?: string | null,
): boolean {
  if (billingMode === "trial") return true;
  return planId === "saas_pro" || planId === "saas_family";
}

/** Self-hosted install: sovereign deployment mode or a sovereign plan. */
export function isSelfHostedGrokContext(
  planId: PlanId | null | undefined,
  deploymentMode?: string | null,
): boolean {
  return (
    deploymentMode === "sovereign" ||
    planId === "sovereign_full" ||
    planId === "sovereign_supporter"
  );
}

export const GROK_INCLUDED_TITLE = "Included with your plan";

export const GROK_INCLUDED_DESCRIPTION =
  "Chat help and AI insights are included with the Solo trial, Solo, and Family — no personal API key required.";

export const GROK_INCLUDED_EARLY_ACCESS_NOTE =
  "During early access, Westara connects your household to chat help when platform access is enabled. Open AI from the top bar — your plan quota applies.";

export const GROK_INCLUDED_DPA_NOTE =
  "When you use chat help on a paid plan, Westara sends scoped context to our AI partner on your behalf under our data processing agreement.";

export const GROK_ADVANCED_BYOK_TITLE = "Advanced — use your own xAI API key";

export const GROK_ADVANCED_BYOK_DESCRIPTION =
  "Optional for power users or self-hosted installs. Your key overrides any platform connection and bills your console.x.ai account directly.";

export const GROK_FREE_PLAN_UPGRADE_HINT =
  "Upgrade to Solo or Family for AI insights, chat help, and bank autopilot — no separate setup.";

export function labelForGrokPlanInclusion(
  planId: PlanId | null,
  hasUserApiKey: boolean,
  billingMode?: string | null,
): string {
  if (hasUserApiKey) return "Your API key";
  if (isSaasGrokIncludedPlan(planId, billingMode)) return GROK_INCLUDED_TITLE;
  if (isGrokIncludedPlan(planId, billingMode)) return "Included (sovereign)";
  return "Not included on Free";
}
