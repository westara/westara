import { describe, expect, it } from "vitest";

import {
  aiMonthlyPeriodStart,
  aiMonthlyQuotaScope,
  aiMonthlyResetAt,
  canConsumeQuota,
  canConsumeSnapshotQuota,
  type EntitlementSnapshot,
  FAMILY_AI_MONTHLY_POLICY,
  type FamilyAiMonthlyPolicy,
  FEATURE_KEYS,
  familyAiMonthlyCatalogQuota,
  getQuotaLimit,
  hasFeatureAccess,
  isUnlimitedQuota,
  isWithinQuota,
  type PlanId,
  QUOTA_KEYS,
  SIGNUP_TRIAL_FEATURE_KEYS,
  SIGNUP_TRIAL_QUOTAS,
  unlimitedQuota,
} from "./catalog-shared";
import { getPlanDefinition } from "./plans-shared";

const sampleSnapshot = (
  overrides?: Partial<EntitlementSnapshot>,
): EntitlementSnapshot => ({
  planId: "saas_free",
  billingMode: "subscription",
  features: Object.fromEntries(
    FEATURE_KEYS.map((k) => [k, false]),
  ) as EntitlementSnapshot["features"],
  quotas: {
    max_symbols: 25,
    max_household_members: 1,
    max_watchlist_items: 10,
    max_ai_messages_month: 0,
  },
  supporterTier: "none",
  source: "plan",
  ...overrides,
});

describe("catalog keys", () => {
  it("lists stable feature and quota keys", () => {
    expect(FEATURE_KEYS).toContain("ai_chat");
    expect(FEATURE_KEYS).toContain("bank_open_banking");
    expect(FEATURE_KEYS).toContain("household_contracts");
    expect(FEATURE_KEYS).toContain("two_factor");
    expect(QUOTA_KEYS).toContain("max_symbols");
    expect(QUOTA_KEYS).toContain("max_ai_messages_month");
  });
});

describe("unlimitedQuota helpers", () => {
  it("uses negative sentinel for unlimited", () => {
    expect(unlimitedQuota()).toBe(-1);
    expect(isUnlimitedQuota(-1)).toBe(true);
    expect(isUnlimitedQuota(0)).toBe(false);
    expect(isUnlimitedQuota(10)).toBe(false);
  });
});

describe("hasFeatureAccess / isWithinQuota", () => {
  it("reads feature flags from the snapshot", () => {
    const locked = sampleSnapshot();
    expect(hasFeatureAccess(locked, "ai_chat")).toBe(false);
    const open = sampleSnapshot({
      features: { ...locked.features, ai_chat: true },
    });
    expect(hasFeatureAccess(open, "ai_chat")).toBe(true);
  });

  it("unlocks Solo Grok + bank connect during product trial even on Free flags", () => {
    const trial = sampleSnapshot({ billingMode: "trial" });
    expect(hasFeatureAccess(trial, "bank_open_banking")).toBe(true);
    expect(hasFeatureAccess(trial, "ai_chat")).toBe(true);
    expect(hasFeatureAccess(trial, "ai_insights")).toBe(true);
    expect(hasFeatureAccess(trial, "household_invites")).toBe(false);
    // 2FA reads the merged snapshot, so a household override still applies.
    expect(hasFeatureAccess(trial, "two_factor")).toBe(false);
    expect(
      hasFeatureAccess(
        { ...trial, features: { ...trial.features, two_factor: true } },
        "two_factor",
      ),
    ).toBe(true);
    expect(getQuotaLimit(trial, "max_ai_messages_month")).toBe(200);
    expect(isWithinQuota(trial, "max_ai_messages_month", 0)).toBe(true);
    const afterTrial = sampleSnapshot({ billingMode: "none" });
    expect(hasFeatureAccess(afterTrial, "bank_open_banking")).toBe(false);
    expect(hasFeatureAccess(afterTrial, "ai_chat")).toBe(false);
    expect(getQuotaLimit(afterTrial, "max_ai_messages_month")).toBe(0);
  });

  it("keeps signup-trial grants in lockstep with Solo catalog", () => {
    const solo = getPlanDefinition("saas_pro");
    const trialSet = new Set<string>(SIGNUP_TRIAL_FEATURE_KEYS);
    for (const key of FEATURE_KEYS) {
      expect(trialSet.has(key)).toBe(solo.features[key] === true);
    }
    expect(SIGNUP_TRIAL_QUOTAS).toEqual(solo.quotas);
  });

  it("grants captain 2FA on every plan", () => {
    for (const planId of [
      "saas_free",
      "saas_pro",
      "saas_family",
      "sovereign_full",
      "sovereign_supporter",
    ] as const) {
      expect(getPlanDefinition(planId).features.two_factor, planId).toBe(true);
      expect(hasFeatureAccess(planSnapshot(planId), "two_factor"), planId).toBe(
        true,
      );
    }
    for (const billingMode of ["trial", "comped", "none"] as const) {
      for (const planId of ["saas_free", "saas_pro"] as const) {
        expect(
          hasFeatureAccess(planSnapshot(planId, { billingMode }), "two_factor"),
          `${planId}/${billingMode}`,
        ).toBe(true);
      }
    }
  });

  it("enforces finite quotas and allows unlimited", () => {
    const snap = sampleSnapshot();
    expect(getQuotaLimit(snap, "max_symbols")).toBe(25);
    expect(isWithinQuota(snap, "max_symbols", 24)).toBe(true);
    expect(isWithinQuota(snap, "max_symbols", 25)).toBe(false);

    const unlimited = sampleSnapshot({
      quotas: { ...snap.quotas, max_symbols: unlimitedQuota() },
    });
    expect(isWithinQuota(unlimited, "max_symbols", 10_000)).toBe(true);
  });
});

const planSnapshot = (
  planId: PlanId,
  overrides?: Partial<EntitlementSnapshot>,
): EntitlementSnapshot => {
  const plan = getPlanDefinition(planId);
  return sampleSnapshot({
    planId,
    features: { ...plan.features },
    quotas: { ...plan.quotas },
    ...overrides,
  });
};

describe("canConsumeQuota (inclusive limits, pre-action usage + amount)", () => {
  it("Family seats: limit 6 allows the 6th, blocks the 7th", () => {
    expect(canConsumeQuota(6, 5, 1)).toBe(true);
    expect(canConsumeQuota(6, 6, 1)).toBe(false);
  });

  it("AI credits: limit 200 is inclusive and credit-weighted", () => {
    expect(canConsumeQuota(200, 199, 1)).toBe(true);
    expect(canConsumeQuota(200, 200, 1)).toBe(false);
    expect(canConsumeQuota(200, 198, 5)).toBe(false);
    expect(canConsumeQuota(200, 195, 5)).toBe(true);
  });

  it("defaults amount to 1", () => {
    expect(canConsumeQuota(10, 9)).toBe(true);
    expect(canConsumeQuota(10, 10)).toBe(false);
  });

  it("limit 0 blocks everything; -1 is unlimited", () => {
    expect(canConsumeQuota(0, 0, 1)).toBe(false);
    expect(canConsumeQuota(unlimitedQuota(), 1_000_000, 50)).toBe(true);
  });

  it("amount 0 checks that current usage fits (downgrade semantics)", () => {
    expect(canConsumeQuota(6, 6, 0)).toBe(true);
    expect(canConsumeQuota(6, 7, 0)).toBe(false);
  });

  it("Free watchlist: 9 + 1 allowed, 10 + 1 blocked", () => {
    const free = planSnapshot("saas_free");
    expect(getQuotaLimit(free, "max_watchlist_items")).toBe(10);
    expect(canConsumeSnapshotQuota(free, "max_watchlist_items", 9, 1)).toBe(
      true,
    );
    expect(canConsumeSnapshotQuota(free, "max_watchlist_items", 10, 1)).toBe(
      false,
    );
  });

  it("uses Solo trial quotas while billingMode is trial", () => {
    const trial = planSnapshot("saas_free", { billingMode: "trial" });
    expect(
      canConsumeSnapshotQuota(trial, "max_ai_messages_month", 199, 1),
    ).toBe(true);
    expect(
      canConsumeSnapshotQuota(trial, "max_ai_messages_month", 200, 1),
    ).toBe(false);
  });
});

describe("AI monthly credits (Solo per person, Family shared pool)", () => {
  const aiOk = (snap: EntitlementSnapshot, used: number, cost: number) =>
    canConsumeSnapshotQuota(snap, "max_ai_messages_month", used, cost);

  it("Solo: 199 used + chat(1) allowed, 200 used blocked, weighted", () => {
    const solo = planSnapshot("saas_pro");
    expect(aiMonthlyQuotaScope(solo)).toBe("user");
    expect(aiOk(solo, 199, 1)).toBe(true);
    expect(aiOk(solo, 200, 1)).toBe(false);
    expect(aiOk(solo, 198, 5)).toBe(false);
    expect(aiOk(solo, 195, 5)).toBe(true);
  });

  it("Solo trial: same per-person inclusive 200 rule", () => {
    const trial = planSnapshot("saas_family", { billingMode: "trial" });
    expect(aiMonthlyQuotaScope(trial)).toBe("user");
    expect(aiOk(trial, 199, 1)).toBe(true);
    expect(aiOk(trial, 200, 1)).toBe(false);
  });

  it("Free: quota 0 blocks every request", () => {
    expect(aiOk(planSnapshot("saas_free"), 0, 1)).toBe(false);
  });

  it("Family: one shared household pool of 300, inclusive and weighted", () => {
    expect(FAMILY_AI_MONTHLY_POLICY).toEqual({
      kind: "household_pool",
      credits: 300,
    });
    const family = planSnapshot("saas_family");
    expect(getQuotaLimit(family, "max_ai_messages_month")).toBe(300);
    expect(aiMonthlyQuotaScope(family)).toBe("household");
    expect(aiOk(family, 299, 1)).toBe(true);
    expect(aiOk(family, 300, 1)).toBe(false);
    expect(aiOk(family, 298, 5)).toBe(false);
    expect(aiOk(family, 295, 5)).toBe(true);
  });

  it("unlimited policy keeps Family unlimited and per-user", () => {
    const policy: FamilyAiMonthlyPolicy = { kind: "unlimited" };
    expect(familyAiMonthlyCatalogQuota(policy)).toBe(unlimitedQuota());
    expect(aiMonthlyQuotaScope(planSnapshot("saas_family"), policy)).toBe(
      "user",
    );
  });

  it("Family household_pool seam: shared scope, inclusive and weighted", () => {
    const pool = 40; // illustrative; real value lives in FAMILY_AI_MONTHLY_POLICY
    const policy: FamilyAiMonthlyPolicy = {
      kind: "household_pool",
      credits: pool,
    };
    expect(familyAiMonthlyCatalogQuota(policy)).toBe(pool);
    const family = planSnapshot("saas_family", {
      quotas: {
        ...getPlanDefinition("saas_family").quotas,
        max_ai_messages_month: familyAiMonthlyCatalogQuota(policy),
      },
    });
    expect(aiMonthlyQuotaScope(family, policy)).toBe("household");
    expect(aiOk(family, pool - 1, 1)).toBe(true);
    expect(aiOk(family, pool, 1)).toBe(false);
    expect(aiOk(family, pool - 2, 5)).toBe(false);
    expect(aiOk(family, pool - 5, 5)).toBe(true);
    // Solo and trial stay per person under a Family pool policy.
    expect(aiMonthlyQuotaScope(planSnapshot("saas_pro"), policy)).toBe("user");
    expect(
      aiMonthlyQuotaScope(
        planSnapshot("saas_family", { billingMode: "trial" }),
        policy,
      ),
    ).toBe("user");
  });

  it("Sovereign plans stay unlimited", () => {
    for (const planId of ["sovereign_full", "sovereign_supporter"] as const) {
      const sov = planSnapshot(planId);
      expect(aiOk(sov, 1_000_000, 5)).toBe(true);
    }
  });

  it("period starts on the 1st and resets on the 1st of next month (UTC)", () => {
    const now = new Date("2026-12-31T23:30:00.000Z");
    expect(aiMonthlyPeriodStart(now).toISOString()).toBe(
      "2026-12-01T00:00:00.000Z",
    );
    expect(aiMonthlyResetAt(now).toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
  });
});
