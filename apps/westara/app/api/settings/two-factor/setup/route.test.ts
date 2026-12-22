import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlanId } from "@/lib/entitlements/catalog-shared";
import {
  type EntitlementOverrideMap,
  mergeEntitlements,
} from "@/lib/entitlements/merge-shared";

const getApiUserId = vi.fn();
const getEntitlementsForUser = vi.fn();
const getCaptainTwoFactorStatus = vi.fn();
const getCaptainEmailForTwoFactor = vi.fn();
const beginCaptainTwoFactorSetup = vi.fn();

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
// Real entitlement check (access → catalog); only the DB-backed TOTP helpers
// are stubbed.
vi.mock("@/lib/auth/two-factor", async () => {
  const { userHasFeature } = await import("@/lib/entitlements/access");
  return {
    userHasCaptainTwoFactorEntitlement: (userId: string) =>
      userHasFeature(userId, "two_factor"),
    getCaptainTwoFactorStatus: (userId: string) =>
      getCaptainTwoFactorStatus(userId),
    getCaptainEmailForTwoFactor: (userId: string) =>
      getCaptainEmailForTwoFactor(userId),
    beginCaptainTwoFactorSetup: (input: { userId: string; email: string }) =>
      beginCaptainTwoFactorSetup(input),
  };
});

import { POST } from "@/app/api/settings/two-factor/setup/route";

function snapshotFor(
  planId: PlanId,
  extra?: {
    billingMode?: "trial" | "comped" | "none";
    overrides?: EntitlementOverrideMap;
  },
) {
  return mergeEntitlements({ mode: "saas", planId, ...extra });
}

function post() {
  return POST(
    new Request("http://localhost/api/settings/two-factor/setup", {
      method: "POST",
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getApiUserId.mockResolvedValue("captain-1");
  getCaptainTwoFactorStatus.mockResolvedValue("disabled");
  getCaptainEmailForTwoFactor.mockResolvedValue("captain@example.com");
  beginCaptainTwoFactorSetup.mockResolvedValue({
    otpauthUri: "otpauth://totp/Westara:captain%40example.com?secret=ABC",
  });
});

describe("POST /api/settings/two-factor/setup", () => {
  it.each([
    ["Free", "saas_free" as const, undefined],
    ["Solo", "saas_pro" as const, undefined],
    ["Solo signup trial", "saas_pro" as const, "trial" as const],
    ["comped Solo", "saas_pro" as const, "comped" as const],
    ["Free after trial", "saas_free" as const, "none" as const],
    ["Family", "saas_family" as const, undefined],
  ])(
    "lets a %s household start authenticator setup",
    async (_label, planId, billingMode) => {
      getEntitlementsForUser.mockResolvedValue(
        snapshotFor(planId, { billingMode }),
      );
      const res = await post();
      expect(res.status).toBe(200);
      const body = (await res.json()) as { otpauthUri?: string };
      expect(body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
      expect(beginCaptainTwoFactorSetup).toHaveBeenCalledWith({
        userId: "captain-1",
        email: "captain@example.com",
      });
    },
  );

  it("still honours an explicit per-household two_factor=false override", async () => {
    getEntitlementsForUser.mockResolvedValue(
      snapshotFor("saas_free", { overrides: { two_factor: false } }),
    );
    const res = await post();
    expect(res.status).toBe(403);
    expect(beginCaptainTwoFactorSetup).not.toHaveBeenCalled();
  });

  it("honours a two_factor=false override during the Solo signup trial", async () => {
    getEntitlementsForUser.mockResolvedValue(
      snapshotFor("saas_pro", {
        billingMode: "trial",
        overrides: { two_factor: false },
      }),
    );
    const res = await post();
    expect(res.status).toBe(403);
    expect(beginCaptainTwoFactorSetup).not.toHaveBeenCalled();
  });

  it("returns 409 when a Solo captain already has 2FA on", async () => {
    getEntitlementsForUser.mockResolvedValue(snapshotFor("saas_pro"));
    getCaptainTwoFactorStatus.mockResolvedValue("enabled");
    const res = await post();
    expect(res.status).toBe(409);
    expect(beginCaptainTwoFactorSetup).not.toHaveBeenCalled();
  });

  it("returns 401 without a session", async () => {
    getApiUserId.mockResolvedValue(null);
    const res = await post();
    expect(res.status).toBe(401);
  });
});
