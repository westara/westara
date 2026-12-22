import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";

const getApiUserId = vi.fn();
const resolveDataScopeHousehold = vi.fn();
const getHouseholdUsage = vi.fn();
const getEntitlementsForHousehold = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));
vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: () =>
    Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/db", () => ({
  withServiceDb: async () => [],
}));
vi.mock("@/lib/entitlements/enforce", () => ({
  resolveDataScopeHousehold: (userId: string) =>
    resolveDataScopeHousehold(userId),
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForHousehold: (householdId: string, userId: string) =>
    getEntitlementsForHousehold(householdId, userId),
}));
vi.mock("@/lib/household/usage", () => {
  return {
    getHouseholdUsage: (userId: string, householdId: string) =>
      getHouseholdUsage(userId, householdId),
    applyUsageLimits: (
      metrics: { key: string; limit: number }[],
      limits: Record<string, number>,
    ) => metrics.map((m) => ({ ...m, limit: limits[m.key] ?? m.limit })),
  };
});
vi.mock("@/lib/household/member-actions", () => ({
  mapHouseholdMemberError: () => ({ message: "error", status: 500 }),
}));
vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: async () => "en",
}));

import { GET } from "@/app/api/settings/household/usage/route";

function familySnapshot(): EntitlementSnapshot {
  const plan = getPlanDefinition("saas_family");
  return {
    planId: "saas_family",
    billingMode: "subscription",
    features: { ...plan.features },
    quotas: { ...plan.quotas },
    supporterTier: "none",
    source: "plan",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  getApiUserId.mockResolvedValue("invited-member");
  resolveDataScopeHousehold.mockResolvedValue({
    id: "hh-family",
    name: "Family",
    ownerId: "owner",
    role: "member",
  });
  getEntitlementsForHousehold.mockResolvedValue(familySnapshot());
  getHouseholdUsage.mockResolvedValue({
    metrics: [
      {
        key: "max_ai_messages_month",
        label: "max_ai_messages_month",
        used: 120,
        limit: -1,
        scope: "household",
        resetsAt: "2026-10-01T00:00:00.000Z",
      },
    ],
    stripeConfigured: false,
    subscriptionStatus: "active",
  });
});

describe("GET /api/settings/household/usage", () => {
  it("uses the data-scope household so invited members see the Family pool", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(resolveDataScopeHousehold).toHaveBeenCalledWith("invited-member");
    expect(getHouseholdUsage).toHaveBeenCalledWith(
      "invited-member",
      "hh-family",
    );
    expect(getEntitlementsForHousehold).toHaveBeenCalledWith(
      "hh-family",
      "invited-member",
    );
    const body = (await res.json()) as {
      usage: {
        planId: string;
        metrics: { key: string; used: number; limit: number; scope: string }[];
      };
    };
    expect(body.usage.planId).toBe("saas_family");
    const ai = body.usage.metrics.find(
      (m) => m.key === "max_ai_messages_month",
    );
    expect(ai).toMatchObject({ used: 120, limit: 300, scope: "household" });
  });

  it("404 when the user has no household", async () => {
    resolveDataScopeHousehold.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(404);
    expect(getHouseholdUsage).not.toHaveBeenCalled();
  });

  it("401 when signed out", async () => {
    getApiUserId.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });
});
