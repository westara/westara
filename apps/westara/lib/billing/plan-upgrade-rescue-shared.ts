/**
 * Calm moment-of-need upgrade rescue — benefit-first deep links at quota/AI friction.
 * Stays on-brand: dismissible, no urgency.
 */

import type { BillingCheckoutSource } from "@/lib/billing/billing-checkout-source-shared";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";
import type { EntitlementErrorPayload } from "@/lib/entitlements/error-payload-shared";
import {
  isEntitlementFrictionPayload,
  parseEntitlementErrorPayload,
} from "@/lib/entitlements/error-payload-shared";

export type PlanUpgradeFrictionKind =
  | "quota_symbols"
  | "quota_watchlist"
  | "ai_gate"
  | "ai_insights"
  | "budget_intelligence"
  | "bank_open_banking";

export const PLAN_UPGRADE_RESCUE_DISMISSED_PREFIX =
  "captain.plan-upgrade-rescue.dismissed.";

const FRICTION_TO_SOURCE: Record<
  PlanUpgradeFrictionKind,
  BillingCheckoutSource
> = {
  quota_symbols: "quota_symbols",
  quota_watchlist: "quota_watchlist",
  ai_gate: "ai_gate",
  ai_insights: "ai_insights",
  budget_intelligence: "budget_intelligence",
  bank_open_banking: "setup_open_banking",
};

const FRICTION_DEFAULT_PLAN: Record<
  PlanUpgradeFrictionKind,
  SaasSubscriptionPlan
> = {
  quota_symbols: "saas_pro",
  quota_watchlist: "saas_pro",
  ai_gate: "saas_pro",
  ai_insights: "saas_pro",
  budget_intelligence: "saas_pro",
  bank_open_banking: "saas_pro",
};

export type PlanUpgradeRescuePanel = {
  kind: PlanUpgradeFrictionKind;
  source: BillingCheckoutSource;
  highlightPlan: SaasSubscriptionPlan;
  upgradeHref: string;
  used: number | null;
  limit: number | null;
};

function planQueryParam(plan: SaasSubscriptionPlan): string {
  return plan === "saas_family" ? "family" : "solo";
}

/** Left-click without modifiers — dialogs often preventDefault on the Link. */
export function planUpgradeClickShouldNavigate(event: {
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}): boolean {
  if ((event.button ?? 0) !== 0) return false;
  return !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function buildHouseholdUsageUpgradeHref(
  plan: SaasSubscriptionPlan,
  source: BillingCheckoutSource,
  options?: {
    offerSlug?: string | null;
    utmCampaign?: string | null;
    promoCode?: string | null;
  },
): string {
  const params = new URLSearchParams({
    plan: planQueryParam(plan),
    source,
  });
  if (options?.offerSlug?.trim()) {
    params.set("offer", options.offerSlug.trim());
  }
  if (options?.utmCampaign?.trim()) {
    params.set("utm_campaign", options.utmCampaign.trim());
  }
  if (options?.promoCode?.trim()) {
    params.set("promo", options.promoCode.trim());
  }
  return `/settings/billing?${params.toString()}`;
}

export function resolvePlanUpgradeFrictionKind(
  payload: EntitlementErrorPayload,
): PlanUpgradeFrictionKind | null {
  if (payload.code === "QUOTA_EXCEEDED") {
    if (payload.quota === "max_watchlist_items") return "quota_watchlist";
    if (payload.quota === "max_symbols") return "quota_symbols";
    const msg = payload.error.toLowerCase();
    if (msg.includes("max_watchlist")) return "quota_watchlist";
    if (msg.includes("max_symbols")) return "quota_symbols";
    return "quota_symbols";
  }

  if (payload.code === "FEATURE_LOCKED") {
    const feature = payload.feature;
    if (feature === "budget_intelligence") return "budget_intelligence";
    if (feature === "bank_open_banking") return "bank_open_banking";
    if (feature === "ai_insights") return "ai_insights";
    if (feature === "ai_chat") return "ai_gate";
    const msg = payload.error.toLowerCase();
    if (msg.includes("bank_open_banking")) return "bank_open_banking";
    if (msg.includes("budget_intelligence")) return "budget_intelligence";
    if (msg.includes("ai_insights")) return "ai_insights";
    if (msg.includes("ai_chat")) return "ai_gate";
    return "ai_gate";
  }

  return null;
}

export function buildPlanUpgradeRescuePanel(input: {
  kind: PlanUpgradeFrictionKind;
  used?: number | null;
  limit?: number | null;
  highlightPlan?: SaasSubscriptionPlan;
  /** Override checkout source (e.g. setup_open_banking on Einrichten). */
  source?: BillingCheckoutSource;
  /** Optional live GTM campaign/offer attribution. */
  offerSlug?: string | null;
  utmCampaign?: string | null;
  promoCode?: string | null;
}): PlanUpgradeRescuePanel {
  const source = input.source ?? FRICTION_TO_SOURCE[input.kind];
  const highlightPlan =
    input.highlightPlan ?? FRICTION_DEFAULT_PLAN[input.kind];

  return {
    kind: input.kind,
    source,
    highlightPlan,
    upgradeHref: buildHouseholdUsageUpgradeHref(highlightPlan, source, {
      offerSlug: input.offerSlug,
      utmCampaign: input.utmCampaign,
      promoCode: input.promoCode,
    }),
    used: input.used ?? null,
    limit: input.limit ?? null,
  };
}

export function planUpgradeRescueFromApiError(
  data: unknown,
  overrides?: {
    used?: number | null;
    limit?: number | null;
  },
): PlanUpgradeRescuePanel | null {
  const payload = parseEntitlementErrorPayload(data);
  if (!isEntitlementFrictionPayload(payload)) return null;
  const kind = resolvePlanUpgradeFrictionKind(payload);
  if (!kind) return null;
  return buildPlanUpgradeRescuePanel({
    kind,
    used: overrides?.used,
    limit: overrides?.limit,
  });
}

function dismissedKey(kind: PlanUpgradeFrictionKind): string {
  return `${PLAN_UPGRADE_RESCUE_DISMISSED_PREFIX}${kind}`;
}

export function readPlanUpgradeRescueDismissed(
  kind: PlanUpgradeFrictionKind,
): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(dismissedKey(kind)) === "1";
  } catch {
    return false;
  }
}

export function dismissPlanUpgradeRescue(kind: PlanUpgradeFrictionKind): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(dismissedKey(kind), "1");
  } catch {
    // Private browsing — ignore.
  }
}

export function shouldShowPlanUpgradeRescue(
  kind: PlanUpgradeFrictionKind,
  options?: { hideWhileOnboarding?: boolean; isSovereign?: boolean },
): boolean {
  if (options?.isSovereign) return false;
  if (options?.hideWhileOnboarding) return false;
  if (readPlanUpgradeRescueDismissed(kind)) return false;
  return true;
}

/** Parse quota used/limit from entitlement error message when API omits fields. */
export function parseQuotaUsageFromMessage(
  message: string,
): { used: number; limit: number } | null {
  const match = message.match(/\((\d+)\/(\d+)\)/);
  if (!match) return null;
  const used = Number.parseInt(match[1] ?? "", 10);
  const limit = Number.parseInt(match[2] ?? "", 10);
  if (!Number.isFinite(used) || !Number.isFinite(limit)) return null;
  return { used, limit };
}
