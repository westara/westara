import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlanId } from "@/lib/entitlements/catalog-shared";
import {
  type EntitlementOverrideMap,
  mergeEntitlements,
} from "@/lib/entitlements/merge-shared";

const getApiUserId = vi.fn();
const getEntitlementsForUser = vi.fn();
const getCaptainTwoFactorStatus = vi.fn();
const completeCaptainTwoFactorSetup = vi.fn();
const recordAttempt = vi.fn();
const clearAttempts = vi.fn();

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
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForUser: (userId: string) => getEntitlementsForUser(userId),
  getEntitlementsForHousehold: async () => null,
}));
vi.mock("@/lib/auth/two-factor-throttle", () => ({
  assertWithinCaptainTwoFactorRateLimit: async () => {},
  CaptainTwoFactorRateLimitError: class extends Error {},
  captainTwoFactorRetryAfterMinutes: () => 15,
  clearCaptainTwoFactorAttempts: (...args: unknown[]) => clearAttempts(...args),
  recordCaptainTwoFactorAttempt: (...args: unknown[]) => recordAttempt(...args),
}));
vi.mock("@/lib/auth/two-factor-session-grant-server", () => ({
  mintCaptainTwoFactorSessionGrant: async () => "grant-token",
}));
// Real entitlement check (access → catalog); only the DB-backed TOTP helpers
// are stubbed.
vi.mock("@/lib/auth/two-factor", async () => {
  const { userHasFeature } = await import("@/lib/entitlements/access");
  return {
    userHasCaptainTwoFactorEntitlement: (userId: string) =>
      userHasFeature(userId, "two_factor"),
    getCaptainTwoFactorStatus: (userId: string) =>
      getCaptainTwoFactorStatus(userId),
    completeCaptainTwoFactorSetup: (input: { userId: string; code: string }) =>
      completeCaptainTwoFactorSetup(input),
  };
});

import { POST } from "@/app/api/settings/two-factor/confirm/route";

function snapshotFor(
  planId: PlanId,
  extra?: {
    billingMode?: "trial" | "comped" | "none";
    overrides?: EntitlementOverrideMap;
  },
) {
  return mergeEntitlements({ mode: "saas", planId, ...extra });
}

function post(body: unknown = { code: "123456" }) {
  return POST(
    new Request("http://localhost/api/settings/two-factor/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getApiUserId.mockResolvedValue("captain-1");
  getCaptainTwoFactorStatus.mockResolvedValue("pending");
  completeCaptainTwoFactorSetup.mockResolvedValue({
    ok: true,
    recoveryCodes: ["aaaa-bbbb"],
  });
});

describe("POST /api/settings/two-factor/confirm", () => {
  it.each([
    ["Free", "saas_free" as const, undefined],
    ["Solo", "saas_pro" as const, undefined],
    ["Solo signup trial", "saas_pro" as const, "trial" as const],
    ["comped Solo", "saas_pro" as const, "comped" as const],
    ["Free after trial", "saas_free" as const, "none" as const],
    ["Family", "saas_family" as const, undefined],
  ])(
    "lets a %s household confirm setup",
    async (_label, planId, billingMode) => {
      getEntitlementsForUser.mockResolvedValue(
        snapshotFor(planId, { billingMode }),
      );
      const res = await post();
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        recoveryCodes?: string[];
        twoFactorGrant?: string;
      };
      expect(body.recoveryCodes).toEqual(["aaaa-bbbb"]);
      expect(body.twoFactorGrant).toBe("grant-token");
      expect(completeCaptainTwoFactorSetup).toHaveBeenCalledWith({
        userId: "captain-1",
        code: "123456",
      });
    },
  );

  it.each([
    ["Free", "saas_free" as const, undefined],
    ["Solo signup trial", "saas_pro" as const, "trial" as const],
    ["Family", "saas_family" as const, undefined],
  ])(
    "returns 403 when a %s household override turns 2FA off",
    async (_label, planId, billingMode) => {
      getEntitlementsForUser.mockResolvedValue(
        snapshotFor(planId, { billingMode, overrides: { two_factor: false } }),
      );
      const res = await post();
      expect(res.status).toBe(403);
      expect(completeCaptainTwoFactorSetup).not.toHaveBeenCalled();
    },
  );

  it("returns 409 when 2FA is already on", async () => {
    getEntitlementsForUser.mockResolvedValue(snapshotFor("saas_free"));
    getCaptainTwoFactorStatus.mockResolvedValue("enabled");
    const res = await post();
    expect(res.status).toBe(409);
    expect(completeCaptainTwoFactorSetup).not.toHaveBeenCalled();
  });

  it("returns 400 before setup was started", async () => {
    getEntitlementsForUser.mockResolvedValue(snapshotFor("saas_free"));
    getCaptainTwoFactorStatus.mockResolvedValue("disabled");
    const res = await post();
    expect(res.status).toBe(400);
  });

  it("returns 401 and records the attempt on a wrong code", async () => {
    getEntitlementsForUser.mockResolvedValue(snapshotFor("saas_pro"));
    completeCaptainTwoFactorSetup.mockResolvedValue({ ok: false });
    const res = await post();
    expect(res.status).toBe(401);
    expect(recordAttempt).toHaveBeenCalledWith("totp_manage", "captain-1");
  });

  it("returns 401 without a session", async () => {
    getApiUserId.mockResolvedValue(null);
    const res = await post();
    expect(res.status).toBe(401);
  });
});
