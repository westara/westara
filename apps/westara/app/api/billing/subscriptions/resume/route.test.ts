import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
const getPrimaryHouseholdForUser = vi.hoisted(() => vi.fn());
const loadSaasBillingRow = vi.hoisted(() => vi.fn());
const subscriptionsRetrieve = vi.hoisted(() => vi.fn());
const subscriptionsUpdate = vi.hoisted(() => vi.fn());
const syncFromSubscription = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));
vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: () =>
    Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/db", () => ({ withServiceDb: vi.fn() }));
vi.mock("@/lib/billing/mode", () => ({
  assertSaaSSubscriptionsEnabled: vi.fn(),
  BillingModeError: class BillingModeError extends Error {},
}));
vi.mock("@/lib/billing/donations", () => ({
  DonationError: class DonationError extends Error {},
}));
vi.mock("@/lib/entitlements/household", () => ({
  getPrimaryHouseholdForUser: (userId: string) =>
    getPrimaryHouseholdForUser(userId),
}));
vi.mock("@/lib/billing/load-saas-billing-row", () => ({
  loadSaasBillingRow: (householdId: string) => loadSaasBillingRow(householdId),
}));
vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    subscriptions: {
      retrieve: subscriptionsRetrieve,
      update: subscriptionsUpdate,
    },
  }),
}));
vi.mock("@/lib/billing/subscription-sync", () => ({
  syncFromSubscription: (sub: unknown) => syncFromSubscription(sub),
}));

import { POST } from "@/app/api/billing/subscriptions/resume/route";

const PERIOD_END = Date.UTC(2026, 9, 27) / 1000;

function request() {
  return new Request(
    "https://app.example.test/api/billing/subscriptions/resume",
    {
      method: "POST",
    },
  );
}

describe("POST /api/billing/subscriptions/resume", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadSaasBillingRow.mockResolvedValue({
      planId: "saas_family",
      stripeSubscriptionId: "sub_123",
    });
    subscriptionsRetrieve.mockResolvedValue({
      id: "sub_123",
      status: "active",
      cancel_at_period_end: true,
      cancel_at: PERIOD_END,
      items: { data: [{ current_period_end: PERIOD_END }] },
    });
    subscriptionsUpdate.mockResolvedValue({ id: "sub_123" });
    syncFromSubscription.mockResolvedValue({ applied: true });
  });

  it("returns 401 when signed out", async () => {
    getApiUserId.mockResolvedValue(null);
    const res = await POST(request());
    expect(res.status).toBe(401);
    expect(subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it.each(["admin", "member", "viewer"])(
    "returns 403 OWNER_REQUIRED for household %s",
    async (role) => {
      getApiUserId.mockResolvedValue("user_1");
      getPrimaryHouseholdForUser.mockResolvedValue({ id: "hh_1", role });
      const res = await POST(request());
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: "OWNER_REQUIRED" });
      expect(subscriptionsUpdate).not.toHaveBeenCalled();
    },
  );

  it("returns 403 when the user has no household", async () => {
    getApiUserId.mockResolvedValue("user_1");
    getPrimaryHouseholdForUser.mockResolvedValue(null);
    const res = await POST(request());
    expect(res.status).toBe(403);
    expect(subscriptionsUpdate).not.toHaveBeenCalled();
  });

  it("owner resumes: clears cancel_at_period_end and syncs", async () => {
    getApiUserId.mockResolvedValue("user_1");
    getPrimaryHouseholdForUser.mockResolvedValue({ id: "hh_1", role: "owner" });
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, resumed: true });
    expect(subscriptionsUpdate).toHaveBeenCalledWith("sub_123", {
      cancel_at_period_end: false,
    });
    expect(syncFromSubscription).toHaveBeenCalledWith({ id: "sub_123" });
  });

  it("owner without a pending cancel is a no-op", async () => {
    getApiUserId.mockResolvedValue("user_1");
    getPrimaryHouseholdForUser.mockResolvedValue({ id: "hh_1", role: "owner" });
    subscriptionsRetrieve.mockResolvedValue({
      id: "sub_123",
      status: "active",
      cancel_at_period_end: false,
      cancel_at: null,
      items: { data: [{ current_period_end: PERIOD_END }] },
    });
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ resumed: false });
    expect(subscriptionsUpdate).not.toHaveBeenCalled();
  });
});
