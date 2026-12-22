import { beforeEach, describe, expect, it, vi } from "vitest";

// Route through the REAL helper; only its read dependencies are faked.
const getApiUserId = vi.hoisted(() => vi.fn());
const reportWarning = vi.hoisted(() => vi.fn());
const latestConsent = vi.hoisted(() => vi.fn());

const mode = vi.hoisted(() => ({
  value: "live" as "live" | "sandbox" | "missing",
}));
const retrieve = vi.hoisted(() => vi.fn());
const getStripeClient = vi.hoisted(() => vi.fn());
const withServiceDbMock = vi.hoisted(() => vi.fn());
const getPrimaryHouseholdForUser = vi.hoisted(() => vi.fn());
const billingRow = vi.hoisted(() => ({
  value: {
    planId: "saas_pro",
    paymentMethod: "stripe",
    stripeSubscriptionId: "sub_live",
    stripeSubscriptionIdSandbox: "sub_test",
  } as {
    planId: string;
    paymentMethod: string | null;
    stripeSubscriptionId: string | null;
    stripeSubscriptionIdSandbox: string | null;
  } | null,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/billing/stripe-mode", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/billing/stripe-mode")
  >("@/lib/billing/stripe-mode");
  return {
    ...actual,
    resolveStripeAccountMode: async () => {
      if (mode.value === "missing") throw new actual.StripeModeNotLoadedError();
      return mode.value;
    },
  };
});

vi.mock("@/lib/billing/config", () => ({
  isStripeConfigured: () => true,
}));

vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => getStripeClient(),
}));

vi.mock("@/lib/entitlements/household", () => ({
  getPrimaryHouseholdForUser: (...args: unknown[]) =>
    getPrimaryHouseholdForUser(...args),
}));

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => Promise<unknown>) =>
    withServiceDbMock(fn),
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));
vi.mock("@/lib/observability/report-exception", () => ({
  reportWarning: (...args: unknown[]) => reportWarning(...args),
}));
vi.mock("@/lib/billing/contract-request-adapters", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/billing/contract-request-adapters")
  >("@/lib/billing/contract-request-adapters");
  return {
    ...actual,
    contractRequestDbStore: {
      ...actual.contractRequestDbStore,
      latestConsent: (...args: unknown[]) => latestConsent(...args),
    },
  };
});

import { GET } from "@/app/api/billing/contract-window/route";

function fakeDb() {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (billingRow.value ? [billingRow.value] : []),
        }),
      }),
    }),
  };
}

async function expectUnavailable() {
  const res = await GET();
  expect(res.status).toBe(503);
  const json = (await res.json()) as { error: string; code: string };
  expect(json.code).toBe("CONTRACT_WINDOW_UNAVAILABLE");
  expect(json.error).not.toMatch(/db down|consent down|household down/);
  expect(reportWarning).toHaveBeenCalledWith(
    "billing.contract_window_unavailable",
    expect.objectContaining({ userId: "u1" }),
  );
}

describe("GET /api/billing/contract-window (real helper)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mode.value = "live";
    getApiUserId.mockResolvedValue("u1");
    retrieve.mockReset();
    retrieve.mockRejectedValue(new Error("stripe down"));
    getStripeClient.mockReturnValue({ subscriptions: { retrieve } });
    getPrimaryHouseholdForUser.mockReset();
    getPrimaryHouseholdForUser.mockResolvedValue({ id: "hh_1", role: "owner" });
    billingRow.value = {
      planId: "saas_pro",
      paymentMethod: "stripe",
      stripeSubscriptionId: "sub_live",
      stripeSubscriptionIdSandbox: "sub_test",
    };
    withServiceDbMock.mockReset();
    withServiceDbMock.mockImplementation(async (fn) => fn(fakeDb()));
    latestConsent.mockReset();
    latestConsent.mockResolvedValue({ at: new Date() });
  });

  it("household read failure → 503, not 200/unknown", async () => {
    getPrimaryHouseholdForUser.mockRejectedValue(new Error("household down"));
    await expectUnavailable();
  });

  it("billing read failure → 503, not 200/unknown", async () => {
    withServiceDbMock.mockRejectedValue(new Error("db down"));
    await expectUnavailable();
  });

  it("consent read failure → 503, not 200/unknown", async () => {
    latestConsent.mockRejectedValue(new Error("consent down"));
    await expectUnavailable();
  });

  it("legitimate non-owner stays 200 unknown", async () => {
    getPrimaryHouseholdForUser.mockResolvedValue({
      id: "hh_1",
      role: "member",
    });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      window: { hasPaidContract: false, status: "unknown", endsAt: null },
    });
  });

  it("legitimate no billing row stays 200 unknown", async () => {
    billingRow.value = null;
    const res = await GET();
    expect(res.status).toBe(200);
    const json = (await res.json()) as { window: { status: string } };
    expect(json.window.status).toBe("unknown");
  });

  it("Stripe miss falls back to consent and returns 200 within", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      window: { hasPaidContract: boolean; status: string; endsAt: string };
    };
    expect(json.window.hasPaidContract).toBe(true);
    expect(json.window.status).toBe("within");
    expect(json.window.endsAt).toBeTruthy();
    expect(reportWarning).not.toHaveBeenCalled();
  });
});
