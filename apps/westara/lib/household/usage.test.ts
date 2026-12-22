import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  assertHouseholdMember,
  HouseholdAccessError,
  ensureLoaded,
  resolveMode,
} = vi.hoisted(() => {
  class HouseholdAccessError extends Error {
    readonly code: "NOT_FOUND" | "FORBIDDEN";
    constructor(code: "NOT_FOUND" | "FORBIDDEN", message: string) {
      super(message);
      this.name = "HouseholdAccessError";
      this.code = code;
    }
  }
  return {
    assertHouseholdMember: vi.fn(),
    HouseholdAccessError,
    ensureLoaded: vi.fn(),
    resolveMode: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ withServiceDb: vi.fn() }));
vi.mock("@/lib/household/access", () => ({
  assertHouseholdMember,
  HouseholdAccessError,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: ensureLoaded,
}));
vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: resolveMode,
  StripeModeNotConfiguredError: class StripeModeNotConfiguredError extends Error {
    constructor() {
      super("STRIPE_MODE_NOT_CONFIGURED");
      this.name = "StripeModeNotConfiguredError";
    }
  },
}));
vi.mock("@/lib/billing/config", () => ({
  isStripeConfigured: () => false,
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForHousehold: vi.fn(),
}));
vi.mock("@/lib/household/members", () => ({
  countHouseholdMembers: vi.fn(),
}));
vi.mock("@/lib/household/invites", () => ({
  countPendingInvitesForHousehold: vi.fn(),
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  getAiMonthlyCreditsUsageForScope: vi.fn(),
}));

import { getHouseholdUsage } from "@/lib/household/usage";

describe("getHouseholdUsage", () => {
  beforeEach(() => {
    assertHouseholdMember.mockReset();
    ensureLoaded.mockReset();
    resolveMode.mockReset();
    resolveMode.mockRejectedValue(new Error("STRIPE_MODE_NOT_CONFIGURED"));
  });

  it("rejects a non-member before it reads Stripe mode", async () => {
    const denied = new HouseholdAccessError("FORBIDDEN", "not a member");
    assertHouseholdMember.mockRejectedValue(denied);

    await expect(getHouseholdUsage("user-1", "hh-1")).rejects.toBe(denied);
    expect(ensureLoaded).not.toHaveBeenCalled();
    expect(resolveMode).not.toHaveBeenCalled();
  });
});
