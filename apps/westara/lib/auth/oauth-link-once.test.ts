import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { setOauthLinkIntentCookie } from "@/lib/auth/connected-accounts";
import { evaluateOauthSignIn } from "@/lib/auth/oauth-sign-in-policy";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { captainSessions } from "@/lib/db/captain-sessions-schema";

vi.mock("@/lib/db", async () => {
  const { createTableStore } = await import("@/test/table-store");
  const schema = await import("@/lib/db/auth-schema");
  const sessions = await import("@/lib/db/captain-sessions-schema");
  const { db } = createTableStore([
    schema.users,
    schema.accountsAuth,
    schema.verificationTokens,
    sessions.captainSessions,
  ]);
  const run = async (fn: (tx: typeof db) => Promise<unknown>) => fn(db);
  return { withServiceDb: run, withServiceDbTransaction: run };
});
const browser = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  /** Google comes back with the session. Apple's POST does not carry it. */
  signedIn: null as string | null,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = browser.jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    getAll: () => [...browser.jar].map(([name, value]) => ({ name, value })),
    set: (cookie: { name: string; value: string }) =>
      browser.jar.set(cookie.name, cookie.value),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next-auth/jwt", async (original) => ({
  ...(await original<typeof import("next-auth/jwt")>()),
  getToken: async () => (browser.signedIn ? { sub: browser.signedIn } : null),
}));
vi.mock("@/lib/auth/token-version", () => ({
  getLiveUserTokenVersion: async () => 0,
}));
vi.mock("@/lib/deployment/mode", async (original) => ({
  ...(await original<typeof import("@/lib/deployment/mode")>()),
  getDeploymentMode: () => "saas",
}));
vi.mock("@/lib/deployment/registration", () => ({
  resolveRegistrationEnabled: async () => true,
}));
vi.mock("@/lib/household/invites", () => ({
  getInvitePreviewByToken: async () => null,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: async () => undefined,
}));
vi.mock("@/lib/ops/platform-policy", async (original) => ({
  ...(await original<typeof import("@/lib/ops/platform-policy")>()),
  policyGoogleLoginEnabled: () => true,
  policyAppleLoginEnabled: () => true,
}));
vi.mock("@/lib/auth/oauth-providers", async (original) => ({
  ...(await original<typeof import("@/lib/auth/oauth-providers")>()),
  shouldRegisterGoogleProvider: () => true,
  shouldRegisterAppleProvider: () => true,
}));

const LINKED = { kind: "allow", reason: "explicit_link" };
const REFUSED = {
  kind: "deny",
  code: "OAUTH_LINK_REQUIRES_INTENT",
  attachUserId: null,
};

describe("connecting Google or Apple", () => {
  let userId = "";
  let email = "";
  let sid = "";

  const start = (provider: "google" | "apple", from: string | undefined) =>
    setOauthLinkIntentCookie({ userId, sid: from, provider });
  const google = () => {
    browser.signedIn = userId;
    return evaluateOauthSignIn({
      provider: "google",
      providerAccountId: randomUUID(),
      email,
      profile: { email_verified: true },
    });
  };
  /** Its own hidden address, so nothing ties it to the account's email. */
  const apple = () => {
    browser.signedIn = null;
    return evaluateOauthSignIn({
      provider: "apple",
      providerAccountId: randomUUID(),
      email: `${randomUUID()}@privaterelay.appleid.com`,
    });
  };

  // The first call loads the policy modules.
  beforeAll(async () => {
    await import("@/lib/auth/oauth-sign-in-policy");
  }, 60_000);
  beforeEach(async () => {
    vi.useRealTimers();
    browser.jar.clear();
    browser.signedIn = null;
    userId = randomUUID();
    sid = randomUUID();
    email = `vitest-${userId}@example.com`;
    await withServiceDb(async (db) => {
      await db.insert(users).values({ id: userId, email, tokenVersion: 0 });
      await db
        .insert(captainSessions)
        .values({ id: sid, userId, deviceLabel: "vitest" });
    });
  });

  it.each([
    ["google", google],
    ["apple", apple],
  ] as const)("works once (%s)", async (provider, comeBack) => {
    await start(provider, sid);
    // The same cookie again, as a copy of it would be.
    expect(await comeBack()).toMatchObject(LINKED);
    expect(await comeBack()).toMatchObject(REFUSED);
  });

  it("lets only one of two at once through", async () => {
    await start("apple", sid);
    const kinds = (await Promise.all([apple(), apple()])).map((r) => r.kind);
    expect(kinds.sort()).toEqual(["allow", "deny"]);
  });

  it("connects the provider that was chosen", async () => {
    await start("apple", sid);
    expect(await google()).toMatchObject(REFUSED);
    expect(await apple()).toMatchObject(LINKED);
  });

  it("ends with the session that asked", async () => {
    await start("apple", sid);
    await withServiceDb((db) =>
      db
        .update(captainSessions)
        .set({ revokedAt: new Date() })
        .where(eq(captainSessions.id, sid)),
    );
    expect(await apple()).toMatchObject(REFUSED);
  });

  it("still works for a session without a device row", async () => {
    await start("google", undefined);
    expect(await google()).toMatchObject(LINKED);
  });

  it("is used up by a finished link only", async () => {
    await start("google", sid);
    browser.signedIn = userId;
    const other = await evaluateOauthSignIn({
      provider: "google",
      providerAccountId: randomUUID(),
      email: "somebody-else@example.com",
      profile: { email_verified: true },
    });
    expect(other).toMatchObject({ code: "OAUTH_LINK_EMAIL_MISMATCH" });
    expect(await google()).toMatchObject(LINKED);
  });
});
