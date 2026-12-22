/**
 * Single vocabulary for Grok access paths — Ops, Grok Hub, Radar, errors.
 *
 * Layers:
 *   L1 platform (XAI_API_KEY + ENABLE_PLATFORM_GROK) → included Solo/Family
 *   L2 tenant BYOK (user key) → overrides L1, bills customer console
 *   none → plan upgrade, setup, or advanced key
 */

import type { XaiKeySource } from "@/lib/captain/integrations/xai-integration-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";

/** Who actually pays xAI for this captain's live calls. */
export type GrokWhoPays = "platform" | "customer" | "none";

/** Effective inference path after plan + env + BYOK resolution. */
export type GrokAccessPath = "platform" | "byok" | "none";

/**
 * Captain-facing path kinds (Hub + Radar badges).
 * Never use "demo" here — Demo Mode is a separate offline preview toggle.
 */
export type GrokPathKind =
  | "live_byok"
  | "live_platform"
  | "included_setup"
  | "plan_required"
  | "not_connected";

export type GrokPathTone = "live" | "warn" | "idle";

export type GrokConnectionPathInput = {
  configured: boolean;
  keySource: XaiKeySource;
  grokIncludedWithPlan: boolean;
  platformGrokEnabled: boolean;
  hasUserApiKey?: boolean;
  planId?: PlanId | null;
};

export type GrokConnectionPathSnapshot = {
  path: GrokAccessPath;
  kind: GrokPathKind;
  tone: GrokPathTone;
  whoPays: GrokWhoPays;
  /** Plan markets Grok as included (Solo/Family/sovereign). */
  planIncludesGrok: boolean;
  /**
   * Platform flag on — Solo/Family *may* use env key when no BYOK.
   * Does not guarantee env key is present (that is `configured` + env source).
   */
  platformGrokEnabled: boolean;
  /** Live inference available for this captain right now. */
  live: boolean;
  /** Solo/Family inclusion marketed but platform path not live and no BYOK. */
  needsPlatformOrByok: boolean;
  /** Free (or non-included) without a personal key. */
  needsPlanOrByok: boolean;
};

/**
 * Resolve the captain's effective Grok path from integration status fields.
 */
export function resolveGrokConnectionPath(
  input: GrokConnectionPathInput,
): GrokConnectionPathSnapshot {
  const planIncludesGrok = input.grokIncludedWithPlan;
  const platformGrokEnabled = input.platformGrokEnabled;
  const hasUserKey = input.hasUserApiKey === true || input.keySource === "user";

  if (input.configured && input.keySource === "user") {
    return {
      path: "byok",
      kind: "live_byok",
      tone: "live",
      whoPays: "customer",
      planIncludesGrok,
      platformGrokEnabled,
      live: true,
      needsPlatformOrByok: false,
      needsPlanOrByok: false,
    };
  }

  if (input.configured && input.keySource === "env") {
    return {
      path: "platform",
      kind: "live_platform",
      tone: "live",
      whoPays: "platform",
      planIncludesGrok,
      platformGrokEnabled,
      live: true,
      needsPlatformOrByok: false,
      needsPlanOrByok: false,
    };
  }

  // Not live
  if (planIncludesGrok) {
    // Paid plan, inclusion marketed, but no usable key
    return {
      path: "none",
      kind: "included_setup",
      tone: "warn",
      whoPays: "none",
      planIncludesGrok,
      platformGrokEnabled,
      live: false,
      needsPlatformOrByok: true,
      needsPlanOrByok: false,
    };
  }

  if (!hasUserKey) {
    return {
      path: "none",
      kind: "plan_required",
      tone: "warn",
      whoPays: "none",
      planIncludesGrok,
      platformGrokEnabled,
      live: false,
      needsPlatformOrByok: false,
      needsPlanOrByok: true,
    };
  }

  return {
    path: "none",
    kind: "not_connected",
    tone: "idle",
    whoPays: "none",
    planIncludesGrok,
    platformGrokEnabled,
    live: false,
    needsPlatformOrByok: false,
    needsPlanOrByok: false,
  };
}

/** Ops-only: deployment readiness for included-plan Grok (not per-tenant). */
export type OpsPlatformGrokReadiness =
  | "live_included"
  | "byok_only"
  | "misconfigured"
  | "not_provisioned";

export type OpsPlatformGrokReadinessInput = {
  xaiApiKeyConfigured: boolean;
  platformGrokEnabled: boolean;
  deploymentMode: "saas" | "sovereign";
};

export type OpsPlatformGrokReadinessSnapshot = {
  readiness: OpsPlatformGrokReadiness;
  tone: "ok" | "warn" | "error";
  /** Who pays when tenants use the platform path. */
  whoPaysWhenIncluded: GrokWhoPays;
  includedPlansCanUsePlatform: boolean;
};

/**
 * Platform deployment readiness for included Solo/Family Grok.
 * Independent of any single captain's BYOK.
 */
export function resolveOpsPlatformGrokReadiness(
  input: OpsPlatformGrokReadinessInput,
): OpsPlatformGrokReadinessSnapshot {
  const { xaiApiKeyConfigured, platformGrokEnabled, deploymentMode } = input;

  // Sovereign always uses deployment key when present
  if (deploymentMode === "sovereign") {
    if (xaiApiKeyConfigured) {
      return {
        readiness: "live_included",
        tone: "ok",
        whoPaysWhenIncluded: "platform",
        includedPlansCanUsePlatform: true,
      };
    }
    return {
      readiness: "not_provisioned",
      tone: "warn",
      whoPaysWhenIncluded: "none",
      includedPlansCanUsePlatform: false,
    };
  }

  if (platformGrokEnabled && xaiApiKeyConfigured) {
    return {
      readiness: "live_included",
      tone: "ok",
      whoPaysWhenIncluded: "platform",
      includedPlansCanUsePlatform: true,
    };
  }

  if (platformGrokEnabled && !xaiApiKeyConfigured) {
    return {
      readiness: "misconfigured",
      tone: "error",
      whoPaysWhenIncluded: "none",
      includedPlansCanUsePlatform: false,
    };
  }

  // Platform flag off
  if (xaiApiKeyConfigured) {
    return {
      readiness: "byok_only",
      tone: "warn",
      whoPaysWhenIncluded: "none",
      includedPlansCanUsePlatform: false,
    };
  }

  return {
    readiness: "not_provisioned",
    tone: "warn",
    whoPaysWhenIncluded: "none",
    includedPlansCanUsePlatform: false,
  };
}

/** Map path kind → IntegrationPanelShell connection status. */
export function grokPathToIntegrationStatus(
  kind: GrokPathKind,
): "connected" | "setup" | "idle" {
  if (kind === "live_byok" || kind === "live_platform") return "connected";
  if (kind === "included_setup" || kind === "plan_required") return "setup";
  return "idle";
}
