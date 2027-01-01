import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getToken = vi.fn();
const getOnboardingStatus = vi.fn();
const getCaptainFocus = vi.fn();
const wizard = { on: true };
const calm = { on: false };

vi.mock("next-auth/jwt", () => ({
  getToken: (...a: unknown[]) => getToken(...a),
}));
vi.mock("@/lib/auth/token-version", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/token-version")>()),
  getUserTokenVersion: vi.fn(async () => 1),
  getLiveUserTokenVersion: vi.fn(async () => 1),
}));
vi.mock("@/lib/auth/captain-session-status", () => ({
  readCaptainSessionSidStatus: vi.fn(async () => "active"),
  readCaptainSessionSidGate: vi.fn(async () => ({
    status: "active",
    reissueUntil: null,
  })),
}));
vi.mock("@/lib/onboarding/onboarding-service", () => ({
  getOnboardingStatus: (...a: unknown[]) => getOnboardingStatus(...a),
  unknownOnboardingStatus: () => ({
    completed: false,
    completedAt: null,
    requiresOnboarding: true,
  }),
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getCaptainFocus: (...a: unknown[]) => getCaptainFocus(...a),
}));
vi.mock("@/lib/onboarding/preference-wizard-shared", async (orig) => ({
  ...(await orig<typeof import("@/lib/onboarding/preference-wizard-shared")>()),
  isPreferenceWizardEnabled: () => wizard.on,
}));
vi.mock("@/lib/onboarding/calm-onboarding-switch", () => ({
  opensOnboardingPage: async () => wizard.on || calm.on,
}));

const { proxy } = await import("./proxy");
const { PARKED_CAPTAIN_ENTRY } = await import(
  "@/lib/onboarding/preference-wizard-shared"
);

const incomplete = {
  completed: false,
  completedAt: null,
  requiresOnboarding: true,
};
const complete = {
  completed: true,
  completedAt: "2026-10-01T00:00:00.000Z",
  requiresOnboarding: false,
};

function req(path: string, headers: Record<string, string> = {}) {
  return new NextRequest(new URL(path, "https://app.westara.io"), { headers });
}

function location(res: Response) {
  const loc = res.headers.get("location");
  if (!loc) return null;
  const u = new URL(loc);
  return `${u.pathname}${u.search}`;
}

describe("proxy onboarding gate", () => {
  beforeEach(() => {
    getToken.mockReset().mockResolvedValue({ sub: "user-1", tokenVersion: 1 });
    getOnboardingStatus.mockReset().mockResolvedValue(incomplete);
    getCaptainFocus.mockReset().mockResolvedValue("unified");
    wizard.on = true;
    calm.on = false;
  });

  it("wizard off, calm sign-up on in Ops: a new account answers its questions first", async () => {
    wizard.on = false;
    calm.on = true;
    const res = await proxy(req("/bridge"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/onboarding");
  });

  it("calm sign-up on: a captain who is set up never sees the questions", async () => {
    wizard.on = false;
    calm.on = true;
    getOnboardingStatus.mockResolvedValue(complete);
    const res = await proxy(req("/budget"));
    expect(res.headers.get("location")).toBeNull();
  });

  it("wizard on: incomplete account gets a 307 to /onboarding", async () => {
    const res = await proxy(req("/bridge"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/onboarding");
    expect(getOnboardingStatus).toHaveBeenCalledWith("user-1");
  });

  it("wizard off: single-hop 307 straight to focus dashboard with hand-off query, which does not bounce back", async () => {
    wizard.on = false;
    const res = await proxy(req("/budget"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/bridge/wealth?setup=1&from=onboarding");

    // Landing on the focus dashboard with the hand-off query stays (no second hop).
    const landed = location(res);
    const last = await proxy(req(landed ?? ""));
    expect(last.headers.get("location")).toBeNull();
    expect(last.status).toBe(200);
  });

  it("rsc header: no lookup", async () => {
    const res = await proxy(req("/bridge", { rsc: "1" }));
    expect(getOnboardingStatus).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBeNull();
  });

  it.each(["/onboarding", "/login", "/api/captain/anything"])(
    "%s: no lookup",
    async (path) => {
      await proxy(req(path));
      expect(getOnboardingStatus).not.toHaveBeenCalled();
    },
  );

  it("failed lookup: onboarding redirect, not a 500", async () => {
    getOnboardingStatus.mockRejectedValue(new Error("neon blip"));
    const res = await proxy(req("/bridge"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/onboarding");
  });

  it("completed onboarding passes through", async () => {
    getOnboardingStatus.mockResolvedValue(complete);
    const res = await proxy(req("/budget"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("wizard off: the parked hand-off opens a dashboard without a loop", async () => {
    wizard.on = false;
    const parked = await proxy(req(PARKED_CAPTAIN_ENTRY));
    expect(parked.status).toBe(307);
    expect(location(parked)).toBe("/bridge/wealth?setup=1&from=onboarding");
    // The dashboard with the hand-off query stays put.
    const landed = await proxy(req("/bridge/wealth?setup=1&from=onboarding"));
    expect(landed.headers.get("location")).toBeNull();
    expect(landed.status).toBe(200);
  });
});

describe("proxy: /bridge opens an Übersicht dashboard", () => {
  beforeEach(() => {
    getToken.mockReset().mockResolvedValue({ sub: "user-1", tokenVersion: 1 });
    getOnboardingStatus.mockReset().mockResolvedValue(complete);
    getCaptainFocus.mockReset().mockResolvedValue("unified");
  });

  function withCookies(path: string, cookie: string) {
    return req(path, { cookie });
  }

  it("a real 307, keeping the query", async () => {
    const res = await proxy(req("/bridge?person=me"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/bridge/wealth?person=me");
    expect(getCaptainFocus).toHaveBeenCalledWith("user-1");
  });

  it("the device's pin, else the last dashboard used here", async () => {
    let res = await proxy(
      withCookies("/bridge", "captain_bridge_last=household"),
    );
    expect(location(res)).toBe("/bridge/household");
    res = await proxy(
      withCookies(
        "/bridge",
        "captain_bridge_last=household; captain_bridge_home=wealth",
      ),
    );
    expect(location(res)).toBe("/bridge/wealth");
  });

  it("a single focus opens its own dashboard", async () => {
    getCaptainFocus.mockResolvedValue("household");
    const res = await proxy(
      withCookies("/bridge", "captain_bridge_home=wealth"),
    );
    expect(location(res)).toBe("/bridge/household");
  });

  it("a failed focus read still lands (Vermögen), not a 500", async () => {
    getCaptainFocus.mockRejectedValue(new Error("neon blip"));
    const res = await proxy(req("/bridge"));
    expect(location(res)).toBe("/bridge/wealth");
  });

  it("soft navs and the dashboards themselves pass through", async () => {
    const rsc = await proxy(req("/bridge", { rsc: "1" }));
    expect(rsc.headers.get("location")).toBeNull();
    const dash = await proxy(req("/bridge/household"));
    expect(dash.headers.get("location")).toBeNull();
    expect(getCaptainFocus).not.toHaveBeenCalled();
  });
});

const { readCaptainSessionSidStatus } = await import(
  "@/lib/auth/captain-session-status"
);

describe("proxy sid reject → clear-stale", () => {
  const sid = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    getToken.mockReset().mockResolvedValue({
      sub: "user-1",
      tokenVersion: 1,
      sid,
    });
    getOnboardingStatus.mockReset().mockResolvedValue(complete);
    vi.mocked(readCaptainSessionSidStatus)
      .mockReset()
      .mockResolvedValue("active");
  });

  it("missing sid row on captain path redirects to /auth/clear-stale", async () => {
    // Warm tokenVersion cache would still say versionOk after an external
    // user delete; sid cascade-delete is what forces logout.
    vi.mocked(readCaptainSessionSidStatus).mockResolvedValue("missing");
    const res = await proxy(req("/bridge"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/auth/clear-stale");
  });

  it("revoked sid on captain path redirects to /auth/clear-stale", async () => {
    vi.mocked(readCaptainSessionSidStatus).mockResolvedValue("revoked");
    const res = await proxy(req("/budget"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/auth/clear-stale");
  });

  it("missing sid on ops path still goes to /ops/login", async () => {
    vi.mocked(readCaptainSessionSidStatus).mockResolvedValue("missing");
    // Ops ships off outside dev / E2E; turn it on to reach the sid check.
    vi.stubEnv("OPS_ENABLED", "true");
    // Staff gate would run after sid — force reject before that.
    const res = await proxy(req("/ops"));
    vi.unstubAllEnvs();
    expect(res.status).toBe(307);
    expect(location(res)?.startsWith("/ops/login")).toBe(true);
  });
});
