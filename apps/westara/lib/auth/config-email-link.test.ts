/**
 * What the emailed link may do, through the real signIn callback of config.ts.
 * No DB, no network.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  existing: null as { id: string } | null,
  registration: true,
  cookiePath: "",
  invite: null as { email: string; expired: boolean } | null,
}));
const dropUnprovenPassword = vi.hoisted(() => vi.fn(async () => true));
const deleteOutstandingEmailCodes = vi.hoisted(() => vi.fn(async () => {}));
const getInvitePreviewByToken = vi.hoisted(() =>
  vi.fn(async (_token: string) => state.invite),
);

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) =>
      name.endsWith("callback-url") && state.cookiePath
        ? { value: state.cookiePath }
        : undefined,
    set: () => undefined,
    delete: () => undefined,
  }),
}));
vi.mock("@/lib/db/auth-db", () => ({ getAuthDb: () => ({}) }));
vi.mock("@auth/drizzle-adapter", () => ({ DrizzleAdapter: () => ({}) }));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  withServiceDb: async (fn: (db: unknown) => unknown) => {
    const chain: unknown = new Proxy(() => chain, {
      get: (_target, key) =>
        key === "limit"
          ? async () => (state.existing ? [state.existing] : [])
          : chain,
    });
    return fn(chain);
  },
}));
vi.mock("@/lib/deployment/registration", async (original) => ({
  ...(await original<typeof import("@/lib/deployment/registration")>()),
  resolveRegistrationEnabled: async () => state.registration,
}));
vi.mock("@/lib/household/invites", async (original) => ({
  ...(await original<typeof import("@/lib/household/invites")>()),
  getInvitePreviewByToken,
}));
vi.mock("@/lib/auth/email-link-account", async (original) => ({
  ...(await original<typeof import("@/lib/auth/email-link-account")>()),
  dropUnprovenPassword,
}));

vi.mock("@/lib/auth/verification-token-cleanup", async (original) => ({
  ...(await original<typeof import("@/lib/auth/verification-token-cleanup")>()),
  deleteOutstandingEmailCodes,
}));

const { getAuthOptions } = await import("@/lib/auth/config");
const { runAuthRequestContext } = await import(
  "@/lib/auth/auth-request-context"
);

const EMAIL = "mia@example.com";
const TOKEN = "e".repeat(64);
const INVITE_PATH = `/invite?token=${TOKEN}`;

/** Someone opens the link. The user id stays a stub, so no side effects run. */
function openLink(callbackPath: string) {
  const signIn = getAuthOptions().callbacks?.signIn;
  if (!signIn) throw new Error("signIn callback missing");
  return runAuthRequestContext(
    undefined,
    () =>
      signIn({
        user: { id: EMAIL, email: EMAIL },
        account: {
          provider: "email",
          type: "email",
          providerAccountId: EMAIL,
        },
      } as Parameters<typeof signIn>[0]),
    { callbackPath, signup: null },
  );
}

describe("opening an emailed link", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.existing = null;
    state.registration = true;
    state.cookiePath = "";
    state.invite = null;
  });

  // Red before: the invite was read from a cookie this device never got.
  it("lets an invited person in while registration is closed, on any device", async () => {
    state.registration = false;
    state.invite = { email: EMAIL, expired: false };
    await openLink(INVITE_PATH);
    expect(getInvitePreviewByToken).toHaveBeenCalledWith(TOKEN);
    expect(dropUnprovenPassword).toHaveBeenCalledWith(EMAIL);
  });

  it("refuses a stranger, an expired invite and someone else's invite", async () => {
    state.registration = false;
    for (const invite of [
      null,
      { email: EMAIL, expired: true },
      { email: "other@example.com", expired: false },
    ]) {
      state.invite = invite;
      const answer = await openLink(INVITE_PATH);
      expect(answer).toMatch(/^\/login\?error=/);
      expect(answer).toContain(encodeURIComponent(INVITE_PATH));
    }
    expect(dropUnprovenPassword).not.toHaveBeenCalled();
    expect(deleteOutstandingEmailCodes).not.toHaveBeenCalled();
  });

  it("spends the code from the same letter", async () => {
    state.existing = { id: "user-1" };
    await openLink("/bridge");
    expect(deleteOutstandingEmailCodes).toHaveBeenCalledWith(
      expect.anything(),
      EMAIL,
    );
  });

  // Red before: a password a stranger had set kept working for them.
  it("drops an unproven password once the owner proves the mailbox", async () => {
    state.existing = { id: "user-1" };
    await openLink("/bridge");
    expect(dropUnprovenPassword).toHaveBeenCalledWith(EMAIL);
  });
});

// Such a row would read as somebody's open email change, or as a sign-in code.
it("the sign-in form cannot store an address that looks like another link", () => {
  const provider = getAuthOptions().providers.find(({ id }) => id === "email");
  const { normalizeIdentifier } = (provider?.options ?? {}) as {
    normalizeIdentifier?: (raw: string) => string;
  };
  expect(normalizeIdentifier?.(` ${EMAIL.toUpperCase()}`)).toBe(EMAIL);
  expect(() =>
    normalizeIdentifier?.(`email-change:${"1".repeat(36)}:${EMAIL}`),
  ).toThrow();
});
