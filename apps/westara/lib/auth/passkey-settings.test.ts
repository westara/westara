import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  passkeysEnabled: null as boolean | null,
  signInAt: 0,
  signInProvider: "email",
  completedAt: "2026-01-01T00:00:00Z" as string | null,
  passkeys: 0,
  dismissed: false,
  demo: false,
  hasPassword: false,
  accounts: [] as unknown[],
  firstTask: true,
}));
const saved = [
  { id: "p1", name: "Phone", createdAt: "2026-12-01", lastUsedAt: null },
];

vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  peekPlatformRuntimeSettings: () => ({
    flags: { passkeysEnabled: state.passkeysEnabled },
  }),
  withPlatformPolicy: async (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/auth/passkeys", () => ({
  listPasskeys: async () =>
    Array.from({ length: state.passkeys }, () => saved[0]),
}));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({
    signInProvider: state.signInProvider,
    signInAt: state.signInAt,
  }),
}));
vi.mock("@/lib/auth/throttle", () => ({
  AuthRateLimitError: class extends Error {},
  consumeAuthRateLimit: vi.fn(),
}));
vi.mock("@/lib/auth/two-factor", () => ({
  isCaptainTwoFactorEnabled: async () => false,
}));
vi.mock("@/lib/captain/whats-new/whats-new-service", () => ({
  hasDismissedNotice: async () => state.dismissed,
}));
vi.mock("@/lib/demo/demo-mail-actor", () => ({
  demoActorIsBlocked: async () => state.demo,
}));
vi.mock("@/lib/onboarding/onboarding-service", () => ({
  getOnboardingStatus: async () => ({ completedAt: state.completedAt }),
}));
vi.mock("@/lib/auth/connected-accounts", () => ({
  listConnectedAccounts: async () => ({
    accounts: state.accounts,
    hasPassword: state.hasPassword,
  }),
}));
vi.mock("@/lib/captain/core/family-wealth-onboarding", () => ({
  hasFirstRealTask: async () => state.firstTask,
}));

const { getPasskeyOffer, getPasskeySettings, requirePasskeyHost } =
  await import("@/lib/auth/passkey-settings");

beforeEach(() => {
  vi.stubEnv("DEPLOYMENT_MODE", "saas");
  vi.stubEnv("NEXTAUTH_URL", "https://app.example.com");
  state.passkeysEnabled = null;
  Object.assign(state, {
    signInAt: Date.now() - 60_000,
    signInProvider: "email",
    completedAt: "2026-01-01T00:00:00Z",
    passkeys: 1,
    dismissed: false,
    demo: false,
    hasPassword: false,
    accounts: [],
    firstTask: true,
  });
});

describe("passkey settings and the Ops switch", () => {
  it("offers and allows a new passkey while it is on", async () => {
    expect(await getPasskeySettings("u1")).toMatchObject({
      available: true,
      paused: false,
      passkeys: saved,
    });
    expect(await requirePasskeyHost("u1")).toMatchObject({
      id: "app.example.com",
    });
  });

  it("keeps the list but adds and offers nothing while it is off", async () => {
    state.passkeysEnabled = false;
    expect(await getPasskeySettings("u1")).toMatchObject({
      available: false,
      paused: true,
      passkeys: saved,
    });
    await expect(requirePasskeyHost("u1")).rejects.toMatchObject({
      code: "PASSKEY_UNAVAILABLE",
    });
    expect(await getPasskeyOffer("u1")).toMatchObject({ show: false });
  });
});

describe("getPasskeyOffer", () => {
  const FIRST = { show: true, later: false, anotherDevice: false };
  const NONE = { show: false, later: false, anotherDevice: false };
  /** Onboarding ended after this sign-in: still the first visit. */
  const firstVisit = () => new Date(Date.now() - 30_000).toISOString();

  beforeEach(() => {
    state.passkeys = 0;
  });

  it("offers one to someone who only has the emailed code", async () => {
    expect(await getPasskeyOffer("u1")).toEqual(FIRST);
  });

  it("waits on the first visit until there is an account or a booking", async () => {
    state.completedAt = firstVisit();
    state.firstTask = false;
    expect(await getPasskeyOffer("u1")).toEqual({ ...NONE, later: true });
    state.firstTask = true;
    expect(await getPasskeyOffer("u1")).toEqual(FIRST);
  });

  it("offers from the second sign-in on, even with nothing added", async () => {
    state.firstTask = false;
    expect(await getPasskeyOffer("u1")).toEqual(FIRST);
  });

  it.each([
    ["Google or Apple is linked", { accounts: [{ provider: "google" }] }],
    ["there is a password", { hasPassword: true }],
    ["the person said no", { dismissed: true }],
    ["Ops switched passkeys off", { passkeysEnabled: false }],
    ["it is the demo", { demo: true }],
    ["onboarding is not done", { completedAt: null }],
    ["they came in with a password", { signInProvider: "credentials" }],
    ["they came in with a passkey", { signInProvider: "passkey" }],
    ["the sign-in is too long ago", { signInAt: Date.now() - 16 * 60_000 }],
  ])("stays quiet when %s", async (_why, change) => {
    Object.assign(state, change);
    expect(await getPasskeyOffer("u1")).toEqual(NONE);
  });

  it("stays quiet where the address cannot hold passkeys", async () => {
    vi.stubEnv("NEXTAUTH_URL", "http://192.168.1.20:3003");
    expect(await getPasskeyOffer("u1")).toEqual(NONE);
  });

  it("asks about this device when the passkey may be on another", async () => {
    // A no to the first offer, or a password, says nothing about a device.
    Object.assign(state, { passkeys: 1, dismissed: true, hasPassword: true });
    expect(await getPasskeyOffer("u1")).toEqual({
      show: true,
      later: false,
      anotherDevice: true,
    });
    state.passkeys = 20;
    expect((await getPasskeyOffer("u1")).show).toBe(false);
  });
});
