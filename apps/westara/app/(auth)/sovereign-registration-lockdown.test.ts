/**
 * Sovereign registration lockdown: a self-hosted install has no public
 * enrolment. Every web path that could create an account answers 404 there,
 * whatever REGISTRATION_ENABLED says and even with a household invite token.
 * SaaS keeps its old behaviour. No DB: every lookup is mocked.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mode, state, fns } = vi.hoisted(() => ({
  mode: { sovereign: true },
  state: { registrationEnabled: true },
  fns: {
    assertWithinAuthRateLimit: vi.fn(async () => undefined),
    recordAuthAttempt: vi.fn(async () => undefined),
    registerCaptainAccount: vi.fn(),
    getInvitePreviewByToken: vi.fn(),
    createHouseholdInvite: vi.fn(),
    getApiUserId: vi.fn(async () => "captain-1"),
    redirect: vi.fn((path: string) => {
      throw new Redirect(path);
    }),
  },
}));

class NotFound extends Error {}
class Redirect extends Error {
  constructor(readonly path: string) {
    super(`redirect:${path}`);
  }
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => mode.sovereign,
  isSaaS: () => !mode.sovereign,
  getDeploymentMode: () => (mode.sovereign ? "sovereign" : "saas"),
}));
vi.mock("@/lib/ops/platform-policy", () => ({
  policyRegistrationEnabled: () => state.registrationEnabled,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  withPlatformPolicy: async (fn: () => boolean) => fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound();
  },
  redirect: (path: string) => fns.redirect(path),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => null,
  getApiUserId: () => fns.getApiUserId(),
}));
vi.mock("@/lib/auth/throttle", () => ({
  AuthRateLimitError: class extends Error {},
  assertWithinAuthRateLimit: fns.assertWithinAuthRateLimit,
  consumeAuthAttemptBudget: async () => true,
  recordAuthAttempt: fns.recordAuthAttempt,
  retryAfterMinutes: () => 1,
}));
vi.mock("@/lib/auth/turnstile", () => ({
  TurnstileError: class extends Error {},
  assertTurnstileToken: async () => undefined,
}));
vi.mock("@/lib/auth/credentials", () => ({
  registerCaptainAccount: fns.registerCaptainAccount,
}));
vi.mock("@/lib/auth/email-verification", () => ({
  createEmailVerificationToken: async () => "token",
  sendEmailVerification: async () => undefined,
}));
vi.mock("@/lib/auth/existing-account-signup-email", () => ({
  sendExistingAccountSignupNotice: async () => undefined,
}));
vi.mock("@/lib/analytics/auth-funnel-outcomes", () => ({
  recordAuthFunnelOutcomeFireAndForget: () => undefined,
}));
vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestAppLocale: async () => "en",
}));
vi.mock("@/lib/db", () => ({
  withServiceDb: async () => [],
  withServiceDbTransaction: async () => null,
}));
vi.mock("@/lib/household/invites", () => ({
  getInvitePreviewByToken: fns.getInvitePreviewByToken,
  createHouseholdInvite: fns.createHouseholdInvite,
  listPendingInvites: async () => [],
}));
vi.mock("@/lib/entitlements/household", () => ({
  getHouseholdForDataScope: async () => ({
    id: "household-1",
    name: "Home",
    ownerId: "captain-1",
    role: "owner",
  }),
  countUsers: async () => 0,
}));
vi.mock("@/components/auth/sign-up-screen", () => ({
  SignUpScreen: () => null,
}));
vi.mock("@/components/auth/household-invite-screen", () => ({
  HouseholdInviteScreen: () => null,
}));
vi.mock("@/lib/deployment/auth-chrome-hrefs", () => ({
  getAuthChromeHrefs: async () => ({ privacyHref: "/p", siteHomeHref: "/" }),
}));

const { POST: registerPost } = await import("@/app/api/auth/register/route");
const { POST: sovereignSetupPost } = await import(
  "@/app/api/setup/sovereign/route"
);
const { POST: invitePost } = await import(
  "@/app/api/settings/household/invites/route"
);
const { getSetupStatus } = await import("@/lib/onboarding/setup-service");
const { default: SignUpPage } = await import("@/app/(auth)/sign-up/page");
const { default: RegisterPage } = await import("@/app/(auth)/register/page");
const { default: SetupPage } = await import("@/app/(auth)/setup/page");
const { default: InvitePage } = await import("@/app/(auth)/invite/page");

const INVITE_TOKEN = "a".repeat(64);
const EMAIL = "mia@example.com";

function jsonRequest(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function registerRequest(extra: Record<string, unknown> = {}) {
  return jsonRequest("http://localhost/api/auth/register", {
    email: EMAIL,
    password: "Quiet-Harbour-4417",
    displayName: "Mia",
    ...extra,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mode.sovereign = true;
  state.registrationEnabled = true;
  fns.registerCaptainAccount.mockResolvedValue({
    id: "user-1",
    email: EMAIL,
  });
  fns.getInvitePreviewByToken.mockResolvedValue({
    email: EMAIL,
    expired: false,
  });
});

describe("sovereign registration lockdown — POST /api/auth/register", () => {
  it("answers 404 with REGISTRATION_ENABLED=true and creates no user", async () => {
    const request = registerRequest();
    const res = await registerPost(request);
    expect(res.status).toBe(404);
    expect(await res.json()).not.toHaveProperty("registrationEnabled");
    expect(fns.registerCaptainAccount).not.toHaveBeenCalled();
    // Before rate limits, body parsing or any lookup.
    expect(fns.assertWithinAuthRateLimit).not.toHaveBeenCalled();
    expect(fns.getInvitePreviewByToken).not.toHaveBeenCalled();
    expect(request.bodyUsed).toBe(false);
  });

  it("answers 404 with a live household invite token", async () => {
    const res = await registerPost(
      registerRequest({ householdInviteToken: INVITE_TOKEN }),
    );
    expect(res.status).toBe(404);
    expect(fns.registerCaptainAccount).not.toHaveBeenCalled();
  });

  it("answers the same 404 when registration is off (no enabled/disabled leak)", async () => {
    state.registrationEnabled = false;
    const res = await registerPost(registerRequest());
    expect(res.status).toBe(404);
  });
});

describe("SaaS keeps POST /api/auth/register", () => {
  beforeEach(() => {
    mode.sovereign = false;
  });

  it("creates the account when registration is open", async () => {
    const res = await registerPost(registerRequest());
    expect(res.status).toBe(200);
    expect(fns.registerCaptainAccount).toHaveBeenCalledTimes(1);
  });

  it("answers 403 when registration is closed", async () => {
    state.registrationEnabled = false;
    fns.getInvitePreviewByToken.mockResolvedValue(null);
    const res = await registerPost(registerRequest());
    expect(res.status).toBe(403);
    expect(fns.registerCaptainAccount).not.toHaveBeenCalled();
  });

  it("answers 400 BREACHED_PASSWORD (not a 500) for a breached password", async () => {
    fns.registerCaptainAccount.mockRejectedValue(
      new Error("BREACHED_PASSWORD"),
    );
    const res = await registerPost(registerRequest());
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      code: "BREACHED_PASSWORD",
      error:
        "This password has appeared in a known data breach. Choose a different password.",
    });
  });
});

describe("sovereign registration lockdown — POST /api/setup/sovereign", () => {
  it.each([true, false])(
    "answers 404 before reading the body (sovereign=%s)",
    async (sovereign) => {
      mode.sovereign = sovereign;
      const request = jsonRequest("http://localhost/api/setup/sovereign", {
        email: EMAIL,
        password: "Quiet-Harbour-4417",
        displayName: "Mia",
      });
      const res = await sovereignSetupPost(request);
      expect(res.status).toBe(404);
      expect(request.bodyUsed).toBe(false);
      expect(fns.assertWithinAuthRateLimit).not.toHaveBeenCalled();
    },
  );
});

describe("sovereign registration lockdown — GET /api/setup/status", () => {
  it("advertises neither enrolment nor /setup on a self-hosted install", async () => {
    await expect(getSetupStatus()).resolves.toEqual({
      mode: "sovereign",
      needsSetup: false,
      registrationEnabled: false,
    });
  });

  it("reports SaaS registration as before", async () => {
    mode.sovereign = false;
    await expect(getSetupStatus()).resolves.toEqual({
      mode: "saas",
      needsSetup: false,
      registrationEnabled: true,
    });
  });
});

describe("sovereign registration lockdown — pages", () => {
  const params = (value: Record<string, string>) => Promise.resolve(value);

  it("/sign-up is 404, also with an invite token", async () => {
    await expect(SignUpPage({ searchParams: params({}) })).rejects.toThrow(
      NotFound,
    );
    await expect(
      SignUpPage({ searchParams: params({ inviteToken: INVITE_TOKEN }) }),
    ).rejects.toThrow(NotFound);
    expect(fns.getInvitePreviewByToken).not.toHaveBeenCalled();
  });

  it("/register is 404", async () => {
    await expect(RegisterPage({ searchParams: params({}) })).rejects.toThrow(
      NotFound,
    );
    expect(fns.redirect).not.toHaveBeenCalled();
  });

  it("/setup is 404", async () => {
    await expect(SetupPage()).rejects.toThrow(NotFound);
  });

  it("/invite is 404", async () => {
    await expect(InvitePage()).rejects.toThrow(NotFound);
  });

  it("SaaS: /setup still redirects to /login and /register to /sign-up", async () => {
    mode.sovereign = false;
    await expect(SetupPage()).rejects.toThrow("redirect:/login");
    await expect(
      RegisterPage({ searchParams: params({ plan: "pro" }) }),
    ).rejects.toThrow("redirect:/sign-up?plan=pro");
  });
});

describe("sovereign registration lockdown — POST /api/settings/household/invites", () => {
  it("refuses email invites on a self-hosted install", async () => {
    const res = await invitePost(
      jsonRequest("http://localhost/api/settings/household/invites", {
        email: "sam@example.com",
        role: "member",
      }),
    );
    expect(res.status).toBe(404);
    expect(fns.createHouseholdInvite).not.toHaveBeenCalled();
  });

  it("SaaS still creates the invite", async () => {
    mode.sovereign = false;
    fns.createHouseholdInvite.mockResolvedValue({ ok: true });
    const res = await invitePost(
      jsonRequest("http://localhost/api/settings/household/invites", {
        email: "sam@example.com",
        role: "member",
      }),
    );
    expect(res.status).toBe(200);
    expect(fns.createHouseholdInvite).toHaveBeenCalledTimes(1);
  });
});
