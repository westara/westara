/** Feature flags and quota keys — client-safe catalog. */

export const FEATURE_KEYS = [
  "ai_insights",
  "ai_chat",
  "advanced_reports",
  "momentum_radar",
  "priority_price_refresh",
  "household_invites",
  "budget_intelligence",
  /** Live bank read (licensed AISP) — Solo/Family SaaS continuous sync. */
  "bank_open_banking",
  "data_export",
  /** Household obligation ledger — Solo/Family/Sovereign. Not a billing SKU. */
  "household_contracts",
  /**
   * Captain authenticator 2FA (TOTP). Every plan, including Free, Solo,
   * the signup trial, Family, and Sovereign. Enrollment is opt-in.
   */
  "two_factor",
  /**
   * Loans given. Every plan can record them. Free is capped at two open
   * rows in the product, not by this flag.
   */
  "receivables",
  /**
   * Physical assets (Sachwerte: home, property, vehicle, valuable).
   * Paid plans only (Solo, Family, signup trial). Hidden on Free and self-host.
   */
  "illiquid_assets",
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const QUOTA_KEYS = [
  "max_symbols",
  "max_household_members",
  "max_watchlist_items",
  "max_ai_messages_month",
] as const;

export type QuotaKey = (typeof QUOTA_KEYS)[number];

/** -1 means unlimited. */
export type QuotaLimits = Record<QuotaKey, number>;

export type FeatureFlags = Record<FeatureKey, boolean>;

export type PlanId =
  | "sovereign_full"
  | "sovereign_supporter"
  | "saas_free"
  | "saas_pro"
  | "saas_family";

export type BillingMode =
  | "none"
  | "donation"
  | "subscription"
  | "comped"
  | "trial";

export type EntitlementSnapshot = {
  planId: PlanId;
  billingMode: BillingMode;
  features: FeatureFlags;
  quotas: QuotaLimits;
  supporterTier: "none" | "one_time" | "recurring";
  source: "plan" | "override" | "merged";
  /** ISO timestamp when a product Solo signup trial ends. Null when not in trial. */
  trialEndsAt?: string | null;
};

export function unlimitedQuota(): number {
  return -1;
}

export function isUnlimitedQuota(value: number): boolean {
  return value < 0;
}

/**
 * Solo catalog while `billingMode` is trial — including Grok (`ai_chat` /
 * `ai_insights`) and live bank connect. Keep in lockstep with `saas_pro`
 * in plans-shared (Vitest asserts parity). Invites stay Family-only.
 */
export const SIGNUP_TRIAL_FEATURE_KEYS = [
  "ai_insights",
  "ai_chat",
  "advanced_reports",
  "momentum_radar",
  "priority_price_refresh",
  "budget_intelligence",
  "bank_open_banking",
  "data_export",
  "household_contracts",
  "two_factor",
  "receivables",
  "illiquid_assets",
] as const satisfies readonly FeatureKey[];

/**
 * Features hidden on self-hosted (Sovereign) servers until a self-host plan
 * or license key exists.
 */
export const SOVEREIGN_EXCLUDED_FEATURE_KEYS = [
  "illiquid_assets",
] as const satisfies readonly FeatureKey[];

export const SIGNUP_TRIAL_QUOTAS: QuotaLimits = {
  max_symbols: 150,
  max_household_members: 1,
  max_watchlist_items: 50,
  max_ai_messages_month: 200,
};

const SIGNUP_TRIAL_FEATURE_SET = new Set<FeatureKey>(SIGNUP_TRIAL_FEATURE_KEYS);

/**
 * Trial grants that a per-household override can still switch off. These are
 * security opt-ins, not paywalled Solo features: `mergeEntitlements` re-applies
 * the override after the trial merge and `hasFeatureAccess` reads the snapshot.
 */
export const SIGNUP_TRIAL_OVERRIDABLE_FEATURE_KEYS = [
  "two_factor",
] as const satisfies readonly FeatureKey[];

const SIGNUP_TRIAL_OVERRIDABLE_SET = new Set<FeatureKey>(
  SIGNUP_TRIAL_OVERRIDABLE_FEATURE_KEYS,
);

export function hasFeatureAccess(
  snapshot: EntitlementSnapshot,
  feature: FeatureKey,
): boolean {
  // Product signup trial is Solo until the window ends — even if a cached
  // snapshot still has Free flags (Grok + live bank connect).
  if (
    snapshot.billingMode === "trial" &&
    SIGNUP_TRIAL_FEATURE_SET.has(feature) &&
    !SIGNUP_TRIAL_OVERRIDABLE_SET.has(feature)
  ) {
    return true;
  }
  return snapshot.features[feature] === true;
}

export function getQuotaLimit(
  snapshot: EntitlementSnapshot,
  quota: QuotaKey,
): number {
  if (snapshot.billingMode === "trial") {
    return SIGNUP_TRIAL_QUOTAS[quota];
  }
  return snapshot.quotas[quota];
}

export function isWithinQuota(
  snapshot: EntitlementSnapshot,
  quota: QuotaKey,
  currentUsage: number,
): boolean {
  const limit = getQuotaLimit(snapshot, quota);
  if (isUnlimitedQuota(limit)) return true;
  return currentUsage < limit;
}

/**
 * Inclusive quota check on a raw limit: a limit of N allows N units in total.
 * `currentUsage` is the usage BEFORE the action; `amount` is what the action
 * consumes (1 seat, 1 watchlist item, weighted AI credits, …).
 * -1 (unlimited) always allows; 0 blocks any positive amount.
 */
export function canConsumeQuota(
  limit: number,
  currentUsage: number,
  amount = 1,
): boolean {
  if (isUnlimitedQuota(limit)) return true;
  return currentUsage + amount <= limit;
}

/** Snapshot variant of {@link canConsumeQuota} (respects trial quotas). */
export function canConsumeSnapshotQuota(
  snapshot: EntitlementSnapshot,
  quota: QuotaKey,
  currentUsage: number,
  amount = 1,
): boolean {
  return canConsumeQuota(getQuotaLimit(snapshot, quota), currentUsage, amount);
}

/**
 * Family (SaaS) monthly AI limit model — the ONE config seam for Family AI.
 * - `unlimited`: no monthly Family limit (catalog -1).
 * - `household_pool`: one shared pool per household per calendar month (UTC),
 *   summed across all members; the Family catalog quota reads `credits`.
 * Solo/trial stay per person via their own catalog quota either way.
 */
export type FamilyAiMonthlyPolicy =
  | { kind: "unlimited" }
  | { kind: "household_pool"; credits: number };

/** Family: 300 KI credits per household per calendar month, shared by all members. */
export const FAMILY_AI_MONTHLY_POLICY: FamilyAiMonthlyPolicy = {
  kind: "household_pool",
  credits: 300,
};

/** Family catalog `max_ai_messages_month` derived from the policy. */
export function familyAiMonthlyCatalogQuota(
  policy: FamilyAiMonthlyPolicy = FAMILY_AI_MONTHLY_POLICY,
): number {
  return policy.kind === "household_pool" ? policy.credits : unlimitedQuota();
}

export type AiMonthlyQuotaScope = "household" | "user";

/**
 * Whose usage counts against `max_ai_messages_month`: the whole household for
 * Family under a pool policy (not during the Solo signup trial), else the user.
 */
export function aiMonthlyQuotaScope(
  snapshot: Pick<EntitlementSnapshot, "planId" | "billingMode">,
  policy: FamilyAiMonthlyPolicy = FAMILY_AI_MONTHLY_POLICY,
): AiMonthlyQuotaScope {
  return policy.kind === "household_pool" &&
    snapshot.planId === "saas_family" &&
    snapshot.billingMode !== "trial"
    ? "household"
    : "user";
}

/** Start of the current AI usage month (1st, 00:00 UTC). */
export function aiMonthlyPeriodStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** When monthly AI credits reset: 1st of next month, 00:00 UTC. */
export function aiMonthlyResetAt(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}
