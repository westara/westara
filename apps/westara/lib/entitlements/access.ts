import "server-only";

import type {
  EntitlementSnapshot,
  FeatureKey,
  QuotaKey,
} from "@/lib/entitlements/catalog-shared";
import {
  getQuotaLimit,
  hasFeatureAccess,
  isWithinQuota,
} from "@/lib/entitlements/catalog-shared";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";

export class EntitlementError extends Error {
  readonly code:
    | "FEATURE_LOCKED"
    | "QUOTA_EXCEEDED"
    | "AI_MONTHLY_LIMIT_REACHED";
  readonly feature?: FeatureKey;
  readonly quota?: QuotaKey;
  /** AI_MONTHLY_LIMIT_REACHED: household pool (Family) or per-user (Solo). */
  readonly scope?: "household" | "user";
  /** AI_MONTHLY_LIMIT_REACHED: ISO reset instant. */
  readonly resetsAt?: string;

  constructor(
    code: EntitlementError["code"],
    message: string,
    meta?: {
      feature?: FeatureKey;
      quota?: QuotaKey;
      scope?: "household" | "user";
      resetsAt?: string;
    },
  ) {
    super(message);
    this.name = "EntitlementError";
    this.code = code;
    this.feature = meta?.feature;
    this.quota = meta?.quota;
    this.scope = meta?.scope;
    this.resetsAt = meta?.resetsAt;
  }
}

export async function getUserEntitlements(
  userId: string,
): Promise<EntitlementSnapshot> {
  const snapshot = await getEntitlementsForUser(userId);
  if (!snapshot) {
    const { buildDefaultEntitlements } = await import(
      "@/lib/entitlements/merge-shared"
    );
    const { getDeploymentMode } = await import("@/lib/deployment/mode");
    return buildDefaultEntitlements(getDeploymentMode());
  }
  return snapshot;
}

export async function userHasFeature(
  userId: string,
  feature: FeatureKey,
): Promise<boolean> {
  const snapshot = await getUserEntitlements(userId);
  return hasFeatureAccess(snapshot, feature);
}

export async function assertUserHasFeature(
  userId: string,
  feature: FeatureKey,
): Promise<void> {
  const allowed = await userHasFeature(userId, feature);
  if (!allowed) {
    throw new EntitlementError(
      "FEATURE_LOCKED",
      `Feature not available on your plan: ${feature}`,
      { feature },
    );
  }
}

export async function assertUserWithinQuota(
  userId: string,
  quota: QuotaKey,
  currentUsage: number,
): Promise<void> {
  const snapshot = await getUserEntitlements(userId);
  if (!isWithinQuota(snapshot, quota, currentUsage)) {
    const limit = getQuotaLimit(snapshot, quota);
    throw new EntitlementError(
      "QUOTA_EXCEEDED",
      `Plan limit reached for ${quota} (${currentUsage}/${limit})`,
      { quota },
    );
  }
}
