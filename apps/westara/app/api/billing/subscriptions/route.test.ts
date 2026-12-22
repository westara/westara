import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
const getSaasBillingPanel = vi.hoisted(() => vi.fn());
const { StripeModeNotConfiguredError } = vi.hoisted(() => {
  class StripeModeNotConfiguredError extends Error {
    readonly code = "STRIPE_MODE_NOT_CONFIGURED" as const;

    constructor() {
      super("STRIPE_MODE_NOT_CONFIGURED");
      this.name = "StripeModeNotConfiguredError";
    }
  }
  return { StripeModeNotConfiguredError };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));
vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: () =>
    Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/billing/stripe-mode", () => ({
  StripeModeNotConfiguredError,
}));
vi.mock("@/lib/billing/subscriptions", () => ({
  getSaasBillingPanel: (userId: string) => getSaasBillingPanel(userId),
}));

import { GET } from "@/app/api/billing/subscriptions/route";

describe("GET /api/billing/subscriptions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when signed out", async () => {
    getApiUserId.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(getSaasBillingPanel).not.toHaveBeenCalled();
  });

  it("returns the entitlement plan when Stripe mode is unset", async () => {
    getApiUserId.mockResolvedValue("user_1");
    getSaasBillingPanel.mockResolvedValue({
      stripeMode: null,
      stripeConfigured: false,
      currentPlanId: "saas_pro",
      subscriptionsEnabled: true,
      plans: [{ planId: "saas_pro", isCurrent: true }],
    });

    const res = await GET();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      ok: true,
      panel: {
        stripeMode: null,
        stripeConfigured: false,
        currentPlanId: "saas_pro",
        subscriptionsEnabled: true,
        plans: [{ planId: "saas_pro", isCurrent: true }],
      },
    });
  });

  it("returns 200 with an empty Stripe list when mode still throws", async () => {
    getApiUserId.mockResolvedValue("user_1");
    getSaasBillingPanel.mockRejectedValue(new StripeModeNotConfiguredError());

    const res = await GET();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      ok: true,
      stripeMode: null,
      subscriptions: [],
      panel: null,
    });
  });

  it("returns 404 when the household has no SaaS billing row", async () => {
    getApiUserId.mockResolvedValue("user_1");
    getSaasBillingPanel.mockResolvedValue(null);

    const res = await GET();
    expect(res.status).toBe(404);
  });
});
