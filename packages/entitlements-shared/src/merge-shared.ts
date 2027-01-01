import type { DeploymentMode } from "@captain/deployment-shared/mode-shared";
import {
  type BillingMode,
  type EntitlementSnapshot,
  FEATURE_KEYS,
  type FeatureFlags,
  type FeatureKey,
  type PlanId,
  QUOTA_KEYS,
  type QuotaKey,
  type QuotaLimits,
  SIGNUP_TRIAL_OVERRIDABLE_FEATURE_KEYS,
  SOVEREIGN_EXCLUDED_FEATURE_KEYS,
} from "./catalog-shared";
import {
  defaultPlanForDeploymentMode,
  getPlanDefinition,
} from "./plans-shared";

export type EntitlementOverrideMap = Partial<
  Record<FeatureKey | QuotaKey, boolean | number>
>;

function cloneFeatures(features: FeatureFlags): FeatureFlags {
  return { ...features };
}

function cloneQuotas(quotas: QuotaLimits): QuotaLimits {
  return { ...quotas };
}

const SOVEREIGN_EXCLUDED_SET = new Set<FeatureKey>(
  SOVEREIGN_EXCLUDED_FEATURE_KEYS,
);

/**
 * Sovereign mode enables self-host catalog features without a subscription,
 * except features explicitly gated out of self-host (e.g. illiquid_assets).
 */
export function grantAllFeaturesInSovereignMode(
  mode: DeploymentMode,
  features: FeatureFlags,
): void {
  if (mode !== "sovereign") return;
  for (const key of FEATURE_KEYS) {
    features[key] = !SOVEREIGN_EXCLUDED_SET.has(key);
  }
}

export function mergeEntitlements(input: {
  mode: DeploymentMode;
  planId: PlanId;
  overrides?: EntitlementOverrideMap;
  supporterTier?: EntitlementSnapshot["supporterTier"];
  billingMode?: BillingMode;
  trialEndsAt?: string | null;
}): EntitlementSnapshot {
  const billingMode = input.billingMode;
  const planId = billingMode === "trial" ? "saas_pro" : input.planId;
  const plan = getPlanDefinition(planId);
  const features = cloneFeatures(plan.features);
  const quotas = cloneQuotas(plan.quotas);

  for (const key of FEATURE_KEYS) {
    const value = input.overrides?.[key];
    if (typeof value === "boolean") {
      features[key] = value;
    }
  }

  for (const key of QUOTA_KEYS) {
    const value = input.overrides?.[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      quotas[key] = value;
    }
  }

  grantAllFeaturesInSovereignMode(input.mode, features);

  // Trial is Solo: Grok + live bank connect. Overrides cannot lock them out.
  if (billingMode === "trial") {
    const solo = getPlanDefinition("saas_pro");
    Object.assign(features, solo.features);
    Object.assign(quotas, solo.quotas);
    // Security opt-ins (2FA) still honour an explicit household override.
    for (const key of SIGNUP_TRIAL_OVERRIDABLE_FEATURE_KEYS) {
      const value = input.overrides?.[key];
      if (typeof value === "boolean") {
        features[key] = value;
      }
    }
  }

  return {
    planId,
    billingMode: billingMode ?? plan.billingMode,
    features,
    quotas,
    supporterTier: input.supporterTier ?? "none",
    source: input.overrides ? "merged" : "plan",
    trialEndsAt: input.trialEndsAt ?? null,
  };
}

export function buildDefaultEntitlements(
  mode: DeploymentMode,
): EntitlementSnapshot {
  return mergeEntitlements({
    mode,
    planId: defaultPlanForDeploymentMode(mode),
  });
}
