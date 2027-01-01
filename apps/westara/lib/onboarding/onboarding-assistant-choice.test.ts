import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  setAiAutoInsightsOff: vi.fn(),
  getOnboardingRow: vi.fn(),
  stamped: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));
vi.mock("@/lib/db", () => ({
  withUserDb: vi.fn(async (_id: string, fn: (db: unknown) => unknown) =>
    fn({
      select: () => ({
        from: () => ({
          where: () => ({ limit: async () => [m.getOnboardingRow()] }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: async () => {
            m.stamped();
          },
        }),
      }),
    }),
  ),
}));
vi.mock("@/lib/db/auth-schema", () => ({ profiles: {}, users: {} }));
vi.mock("@/lib/deployment/mode", () => ({
  isSaaS: () => true,
  isSovereign: () => false,
}));
vi.mock("@/lib/entitlements/access", () => ({
  userHasFeature: vi.fn(async () => false),
}));
vi.mock("@/lib/entitlements/household", () => ({
  ensurePersonalHousehold: vi.fn(),
  ensurePersonalHouseholdNamed: vi.fn(),
  getHouseholdForDataScope: vi.fn(async () => null),
  getPrimaryHouseholdForUser: vi.fn(async () => null),
}));
vi.mock("@/lib/household/invites", () => ({ createHouseholdInvite: vi.fn() }));
vi.mock("@/lib/captain/profile", () => ({ updateCaptainProfile: vi.fn() }));
vi.mock("@/lib/captain/profile/ensure-captain-profile", () => ({
  ensureCaptainProfileShell: vi.fn(),
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: vi.fn(async () => "en"),
  setCaptainFocus: vi.fn(),
  setAiAutoInsightsOff: m.setAiAutoInsightsOff,
}));
vi.mock("@/lib/onboarding/starter-accounts", () => ({
  buildOnboardingSeedPlanForUser: vi.fn(async () => ({
    portfolioChoice: "fresh",
    intent: "fresh",
  })),
  applyOnboardingSeedPlan: vi.fn(),
}));
vi.mock("@/lib/onboarding/onboarding-analytics", () => ({
  logOnboardingAnalytics: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { completeOnboarding } from "@/lib/onboarding/onboarding-service";
import { onboardingCompleteSchema } from "@/lib/validations/onboarding";

const base = {
  profile: {
    displayName: "Alex",
    baseCurrency: "EUR",
    timezone: "Europe/Berlin",
  },
  portfolioChoice: "fresh" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  m.setAiAutoInsightsOff.mockResolvedValue(true);
});

describe.each([
  ["first completion", { onboardingCompletedAt: null }],
  ["already complete", { onboardingCompletedAt: new Date() }],
])("assistant choice on %s", (_name, row) => {
  beforeEach(() => m.getOnboardingRow.mockReturnValue(row));

  it('"none" switches automatic AI insights off', async () => {
    await completeOnboarding("u1", { ...base, assistant: "none" });
    expect(m.setAiAutoInsightsOff).toHaveBeenCalledWith("u1", true);
  });

  it.each(["builtin", "mcp", undefined] as const)(
    "%s leaves the setting alone",
    async (assistant) => {
      await completeOnboarding("u1", { ...base, assistant });
      expect(m.setAiAutoInsightsOff).not.toHaveBeenCalled();
    },
  );

  it("retries a failed write once and then completes", async () => {
    m.setAiAutoInsightsOff
      .mockRejectedValueOnce(new Error("blip"))
      .mockResolvedValueOnce(true);
    await expect(
      completeOnboarding("u1", { ...base, assistant: "none" }),
    ).resolves.toHaveProperty("redirectTo");
    expect(m.setAiAutoInsightsOff).toHaveBeenCalledTimes(2);
  });

  it("fails completion when the write keeps failing, so the captain can retry", async () => {
    m.setAiAutoInsightsOff.mockRejectedValue(new Error("db down"));
    await expect(
      completeOnboarding("u1", { ...base, assistant: "none" }),
    ).rejects.toThrow("db down");
    expect(m.setAiAutoInsightsOff.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("does not stamp completion when the choice could not be saved", async () => {
    m.setAiAutoInsightsOff.mockRejectedValue(new Error("db down"));
    await completeOnboarding("u1", { ...base, assistant: "none" }).catch(
      () => undefined,
    );
    expect(m.stamped).not.toHaveBeenCalled();
  });
});

describe("onboardingCompleteSchema assistant", () => {
  const body = {
    profile: {
      displayName: "Alex",
      baseCurrency: "EUR",
      timezone: "Europe/Berlin",
    },
  };
  it("accepts builtin, mcp and none", () => {
    for (const assistant of ["builtin", "mcp", "none"]) {
      expect(
        onboardingCompleteSchema.safeParse({ ...body, assistant }).success,
      ).toBe(true);
    }
  });
  it("rejects unknown values", () => {
    expect(
      onboardingCompleteSchema.safeParse({ ...body, assistant: "grok" })
        .success,
    ).toBe(false);
  });
});
