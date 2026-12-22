"use client";

import type { FeatureKey, QuotaKey } from "@/lib/entitlements/catalog-shared";
import { useDeploymentContext } from "@/providers/deployment-provider";

export function useEntitlements() {
  const { entitlements, refreshEntitlements, setEntitlements } =
    useDeploymentContext();
  return { entitlements, refreshEntitlements, setEntitlements };
}

export function useHasFeature(feature: FeatureKey): boolean {
  const { hasFeature } = useDeploymentContext();
  return hasFeature(feature);
}

export function useQuotaWithin(quota: QuotaKey, usage: number): boolean {
  const { isWithinQuota } = useDeploymentContext();
  return isWithinQuota(quota, usage);
}
