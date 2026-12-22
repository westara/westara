import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  sovereign: false,
  snapshot: null as EntitlementSnapshot | null,
}));

vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => mocks.sovereign,
  isSaaS: () => !mocks.sovereign,
}));
const householdMocks = vi.hoisted(() => ({
  dataScope: { id: "hh-family" } as { id: string } | null,
  primary: { id: "hh-own" } as { id: string } | null,
}));

vi.mock("@/lib/entitlements/household", () => ({
  getHouseholdForDataScope: vi.fn(async () => householdMocks.dataScope),
  getPrimaryHouseholdForUser: vi.fn(async () => householdMocks.primary),
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForHousehold: vi.fn(async () => mocks.snapshot),
}));

import { EntitlementError } from "@/lib/entitlements/access";
import {
  assertHouseholdQuota,
  assertPrimaryHouseholdAiMonthlyBudget,
  assertPrimaryHouseholdFeature,
  assertPrimaryHouseholdQuota,
  entitlementHttpStatus,
  resolveDataScopeHousehold,
} from "@/lib/entitlements/enforce";

function snapshotFor(
  planId: EntitlementSnapshot["planId"],
  billingMode: EntitlementSnapshot["billingMode"] = "subscription",
): EntitlementSnapshot {
  const plan = getPlanDefinition(planId);
  return {
    planId,
    billingMode,
    features: { ...plan.features },
    quotas: { ...plan.quotas },
    supporterTier: "none",
    source: "plan",
  };
}

async function caught(promise: Promise<unknown>) {
  try {
    await promise;
    return null;
  } catch (err) {
    return err as EntitlementError;
  }
}

beforeEach(() => {
  householdMocks.dataScope = { id: "hh-family" };
  householdMocks.primary = { id: "hh-own" };
  mocks.sovereign = false;
  mocks.snapshot = snapshotFor("saas_family");
});

describe("entitlementHttpStatus", () => {
  it("maps quota errors to 429", () => {
    const error = new EntitlementError("QUOTA_EXCEEDED", "limit", {
      quota: "max_watchlist_items",
    });
    expect(entitlementHttpStatus(error)).toBe(429);
  });

  it("maps monthly AI limit to 429", () => {
    const error = new EntitlementError("AI_MONTHLY_LIMIT_REACHED", "used up");
    expect(entitlementHttpStatus(error)).toBe(429);
  });

  it("maps feature errors to 403", () => {
    const error = new EntitlementError("FEATURE_LOCKED", "locked", {
      feature: "ai_chat",
    });
    expect(entitlementHttpStatus(error)).toBe(403);
  });
});

describe("assertHouseholdQuota (pre-action usage + amount, inclusive)", () => {
  it("Family seats: owner + 4 members + 0 pending → invite allowed", async () => {
    await expect(
      assertHouseholdQuota("u", "hh", "max_household_members", 5, 1),
    ).resolves.toBeUndefined();
  });

  it("Family seats: owner + 4 members + 1 pending → invite blocked", async () => {
    const err = await caught(
      assertHouseholdQuota("u", "hh", "max_household_members", 6, 1),
    );
    expect(err?.code).toBe("QUOTA_EXCEEDED");
  });

  it("Free watchlist: 9 + 1 allowed, 10 + 1 blocked", async () => {
    mocks.snapshot = snapshotFor("saas_free");
    await expect(
      assertPrimaryHouseholdQuota("u", "max_watchlist_items", 9),
    ).resolves.toBeUndefined();
    const err = await caught(
      assertPrimaryHouseholdQuota("u", "max_watchlist_items", 10),
    );
    expect(err?.code).toBe("QUOTA_EXCEEDED");
  });

  it("is a no-op on Sovereign", async () => {
    mocks.sovereign = true;
    mocks.snapshot = snapshotFor("saas_free");
    await expect(
      assertHouseholdQuota("u", "hh", "max_watchlist_items", 10_000, 1),
    ).resolves.toBeUndefined();
  });
});

describe("assertPrimaryHouseholdAiMonthlyBudget", () => {
  it("Family: loads the shared household pool of the data-scope household", async () => {
    const loadUsage = vi.fn(async () => 299);
    await expect(
      assertPrimaryHouseholdAiMonthlyBudget("member", 1, loadUsage),
    ).resolves.toBeUndefined();
    expect(loadUsage).toHaveBeenCalledWith("household", "hh-family");
  });

  it("Family: 300 used → AI_MONTHLY_LIMIT_REACHED (household scope)", async () => {
    const err = await caught(
      assertPrimaryHouseholdAiMonthlyBudget("member", 1, async () => 300),
    );
    expect(err?.code).toBe("AI_MONTHLY_LIMIT_REACHED");
    expect(err?.scope).toBe("household");
    expect(err?.resetsAt).toMatch(/-01T00:00:00\.000Z$/);
    expect(err?.message).toContain("Your household has used up");
    expect(entitlementHttpStatus(err as EntitlementError)).toBe(429);
  });

  it("Family: weighted 298 + 5 blocked", async () => {
    const err = await caught(
      assertPrimaryHouseholdAiMonthlyBudget("member", 5, async () => 298),
    );
    expect(err?.code).toBe("AI_MONTHLY_LIMIT_REACHED");
  });

  it("Solo: per-user usage, 199 + 1 allowed, 200 + 1 blocked", async () => {
    mocks.snapshot = snapshotFor("saas_pro");
    const loadUsage = vi.fn(async () => 199);
    await expect(
      assertPrimaryHouseholdAiMonthlyBudget("solo", 1, loadUsage),
    ).resolves.toBeUndefined();
    expect(loadUsage).toHaveBeenCalledWith("user", "hh-family");

    const err = await caught(
      assertPrimaryHouseholdAiMonthlyBudget("solo", 1, async () => 200),
    );
    expect(err?.code).toBe("AI_MONTHLY_LIMIT_REACHED");
    expect(err?.scope).toBe("user");
    expect(err?.message).toContain("You've used up this month's AI credits");
  });

  it("Free: feature gate blocks; quota 0 keeps the upgrade path", async () => {
    mocks.snapshot = snapshotFor("saas_free");
    const featureErr = await caught(
      assertPrimaryHouseholdFeature("free", "ai_chat"),
    );
    expect(featureErr?.code).toBe("FEATURE_LOCKED");
    const quotaErr = await caught(
      assertPrimaryHouseholdAiMonthlyBudget("free", 1, async () => 0),
    );
    expect(quotaErr?.code).toBe("QUOTA_EXCEEDED");
  });

  it("Sovereign: never checked", async () => {
    mocks.sovereign = true;
    const loadUsage = vi.fn(async () => 1_000_000);
    await expect(
      assertPrimaryHouseholdAiMonthlyBudget("sov", 5, loadUsage),
    ).resolves.toBeUndefined();
    expect(loadUsage).not.toHaveBeenCalled();
  });
});

describe("resolveDataScopeHousehold", () => {
  it("prefers the invited (data-scope) household", async () => {
    expect(await resolveDataScopeHousehold("member")).toEqual({
      id: "hh-family",
    });
  });

  it("falls back to the primary household", async () => {
    householdMocks.dataScope = null;
    expect(await resolveDataScopeHousehold("solo")).toEqual({ id: "hh-own" });
  });

  it("returns null without any household", async () => {
    householdMocks.dataScope = null;
    householdMocks.primary = null;
    expect(await resolveDataScopeHousehold("nobody")).toBeNull();
  });
});
