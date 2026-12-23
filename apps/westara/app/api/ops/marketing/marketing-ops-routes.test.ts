import { beforeEach, describe, expect, it, vi } from "vitest";

const isSaaS = vi.fn(() => true);
const getApiUserId = vi.fn();
const getSession = vi.fn();
const getStaffRolesForUser = vi.fn();
const resolveStaffMfaGate = vi.fn();
const recordOperatorAudit = vi.fn();
const getPlatformActivationSettings = vi.fn();
const setGettingStartedChromeDays = vi.fn();
const getPlatformOnboardingSettings = vi.fn();
const setPlatformOnboardingSettings = vi.fn();
const getMarketingActivationStats = vi.fn();
const loadProductFunnelWeeks = vi.fn();
const loadUmamiFunnel = vi.fn();
const loadUmamiAttribution = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: () => {
    throw new Error("redirect");
  },
}));
vi.mock("@/lib/deployment/mode", () => ({
  isSaaS: () => isSaaS(),
  getDeploymentMode: () => (isSaaS() ? "saas" : "sovereign"),
}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
  getSession: () => getSession(),
}));
vi.mock("@/lib/ops/staff-roles", () => ({
  getStaffRolesForUser: () => getStaffRolesForUser(),
}));
vi.mock("@/lib/ops/staff-mfa-gate", () => ({
  resolveStaffMfaGate: (...args: unknown[]) => resolveStaffMfaGate(...args),
}));
vi.mock("@/lib/ops/operator-audit", () => ({
  recordOperatorAudit: (...args: unknown[]) => recordOperatorAudit(...args),
}));
vi.mock("@/lib/ops/platform-activation-settings", () => ({
  getPlatformActivationSettings: () => getPlatformActivationSettings(),
  setGettingStartedChromeDays: (...args: unknown[]) =>
    setGettingStartedChromeDays(...args),
}));
vi.mock("@/lib/ops/platform-onboarding-settings", () => ({
  getPlatformOnboardingSettings: () => getPlatformOnboardingSettings(),
  setPlatformOnboardingSettings: (...args: unknown[]) =>
    setPlatformOnboardingSettings(...args),
}));
vi.mock("@/lib/ops/activation-stats", () => ({
  getMarketingActivationStats: (...args: unknown[]) =>
    getMarketingActivationStats(...args),
}));
vi.mock("@/lib/analytics/funnel-query", () => ({
  loadProductFunnelWeeks: (...args: unknown[]) =>
    loadProductFunnelWeeks(...args),
}));
vi.mock("@/lib/analytics/umami-funnel-query", () => ({
  loadUmamiFunnel: (...args: unknown[]) => loadUmamiFunnel(...args),
  loadUmamiAttribution: (...args: unknown[]) => loadUmamiAttribution(...args),
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: vi.fn().mockResolvedValue(null),
  peekPlatformRuntimeSettings: vi.fn().mockReturnValue(null),
}));
vi.mock("@/lib/ops/postiz-ops", () => ({
  loadPostizOpsSnapshot: vi.fn().mockResolvedValue({
    status: "unconfigured",
    dashboardUrl: null,
    publishedThisWeekTotal: 0,
    scheduledNext7dTotal: 0,
    failedCount: 0,
    channels: [],
    note: null,
  }),
}));

import {
  GET as getActivationSettings,
  PATCH as patchActivationSettings,
} from "@/app/api/ops/marketing/activation-settings/route";
import { GET as getActivationStats } from "@/app/api/ops/marketing/activation-stats/route";
import { POST as postCopyLint } from "@/app/api/ops/marketing/copy-lint/route";
import {
  GET as getOnboardingSettings,
  PATCH as patchOnboardingSettings,
} from "@/app/api/ops/marketing/onboarding-settings/route";
import { GET as getMarketingPulse } from "@/app/api/ops/marketing/pulse/route";

const USER = "11111111-1111-4111-8111-111111111111";
const BASE = "https://app.westara.test/api/ops/marketing";

function patch(path: string, body: unknown) {
  return new Request(`${BASE}/${path}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const calls = [
  {
    name: "GET activation-settings",
    run: () =>
      getActivationSettings(new Request(`${BASE}/activation-settings`)),
  },
  {
    name: "PATCH activation-settings",
    run: () =>
      patchActivationSettings(
        patch("activation-settings", { gettingStartedChromeDays: 14 }),
      ),
  },
  {
    name: "GET onboarding-settings",
    run: () =>
      getOnboardingSettings(new Request(`${BASE}/onboarding-settings`)),
  },
  {
    name: "PATCH onboarding-settings",
    run: () =>
      patchOnboardingSettings(
        patch("onboarding-settings", {
          starterShells: "minimal",
          matchFocus: true,
        }),
      ),
  },
  {
    name: "GET activation-stats",
    run: () => getActivationStats(new Request(`${BASE}/activation-stats`)),
  },
  {
    name: "GET pulse",
    run: () => getMarketingPulse(),
  },
  {
    name: "POST copy-lint",
    run: () =>
      postCopyLint(
        new Request(`${BASE}/copy-lint`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            text: "Westara Software — morning view.",
            surface: "social_post",
          }),
        }),
      ),
  },
] as const;

const cases = calls.map((entry) => [entry.name, entry.run] as const);

function expectNoWork() {
  expect(getPlatformActivationSettings).not.toHaveBeenCalled();
  expect(setGettingStartedChromeDays).not.toHaveBeenCalled();
  expect(getPlatformOnboardingSettings).not.toHaveBeenCalled();
  expect(setPlatformOnboardingSettings).not.toHaveBeenCalled();
  expect(getMarketingActivationStats).not.toHaveBeenCalled();
  expect(loadProductFunnelWeeks).not.toHaveBeenCalled();
  expect(recordOperatorAudit).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  isSaaS.mockReturnValue(true);
  getApiUserId.mockResolvedValue(USER);
  getSession.mockResolvedValue({ staffMfaVerified: true });
  getStaffRolesForUser.mockResolvedValue(["billing"]);
  resolveStaffMfaGate.mockResolvedValue("ok");
  recordOperatorAudit.mockResolvedValue(undefined);
  getPlatformActivationSettings.mockResolvedValue({
    gettingStartedChromeDays: 7,
  });
  setGettingStartedChromeDays.mockResolvedValue({
    gettingStartedChromeDays: 14,
  });
  getPlatformOnboardingSettings.mockResolvedValue({
    starterShells: "off",
    matchFocus: false,
  });
  setPlatformOnboardingSettings.mockResolvedValue({
    starterShells: "minimal",
    matchFocus: true,
  });
  getMarketingActivationStats.mockResolvedValue({ cohortDays: 30 });
  loadProductFunnelWeeks.mockResolvedValue({
    weeks: [],
    paidStartUnknown: 0,
    netWorth7d: { signUps: 0, reached: 0 },
    firstSession7d: { signUps: 0, reached: 0 },
    attribution28d: {
      windowDays: 28,
      totalSignUps: 0,
      bySource: [],
      byCampaign: [],
      byRef: [],
    },
  });
  loadUmamiFunnel.mockResolvedValue({
    connected: false,
    weeks: [],
    events: [],
    note: null,
  });
  loadUmamiAttribution.mockResolvedValue(null);
});

describe("marketing ops routes use the shared ops guard", () => {
  it.each(cases)("%s is 404 outside SaaS", async (_name, run) => {
    isSaaS.mockReturnValue(false);
    const res = await run();
    expect(res.status).toBe(404);
    expect(getApiUserId).not.toHaveBeenCalled();
    expectNoWork();
  });

  it.each(cases)("%s is 401 when signed out", async (_name, run) => {
    getApiUserId.mockResolvedValue(null);
    const res = await run();
    expect(res.status).toBe(401);
    expectNoWork();
  });

  it.each(cases)(
    "%s is 403 for staff without billing:comped",
    async (_name, run) => {
      getStaffRolesForUser.mockResolvedValue(["support"]);
      const res = await run();
      expect(res.status).toBe(403);
      expectNoWork();
    },
  );

  it.each(cases)(
    "%s is 403 STAFF_MFA_REQUIRED until staff MFA is verified",
    async (_name, run) => {
      getSession.mockResolvedValue({ staffMfaVerified: false });
      resolveStaffMfaGate.mockResolvedValue("verify_required");
      const res = await run();
      expect(res.status).toBe(403);
      await expect(res.json()).resolves.toMatchObject({
        code: "STAFF_MFA_REQUIRED",
      });
      expectNoWork();
    },
  );

  it.each(cases)(
    "%s succeeds for billing staff with MFA",
    async (_name, run) => {
      const res = await run();
      expect(res.status).toBe(200);
    },
  );
});

describe("marketing ops writes are attributed and audited", () => {
  it("activation-settings PATCH saves as the staff user and audits", async () => {
    const res = await patchActivationSettings(
      patch("activation-settings", { gettingStartedChromeDays: 14 }),
    );
    expect(res.status).toBe(200);
    expect(setGettingStartedChromeDays).toHaveBeenCalledWith(14, USER);
    expect(recordOperatorAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: USER,
        entityId: "activation_settings",
      }),
    );
  });

  it("onboarding-settings PATCH saves as the staff user and audits", async () => {
    const res = await patchOnboardingSettings(
      patch("onboarding-settings", {
        starterShells: "minimal",
        matchFocus: true,
      }),
    );
    expect(res.status).toBe(200);
    expect(setPlatformOnboardingSettings).toHaveBeenCalledWith(
      { starterShells: "minimal", matchFocus: true },
      USER,
    );
    expect(recordOperatorAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: USER,
        entityId: "onboarding_settings",
      }),
    );
  });

  it("an invalid PATCH body is 400 and writes nothing", async () => {
    const res = await patchActivationSettings(
      patch("activation-settings", { gettingStartedChromeDays: "soon" }),
    );
    expect(res.status).toBe(400);
    expect(setGettingStartedChromeDays).not.toHaveBeenCalled();
    expect(recordOperatorAudit).not.toHaveBeenCalled();
  });

  it("copy-lint rejects malformed payload with 400", async () => {
    const res = await postCopyLint(
      new Request(`${BASE}/copy-lint`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ surface: "invalid_surface" }),
      }),
    );
    expect(res.status).toBe(400);
  });
});
