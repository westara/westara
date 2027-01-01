/**
 * "Confirm with passkey" from the device's answer to the change it allows: the
 * real routes, the real WebAuthn checks and a passkey device in software. Runs
 * twice: `passkey-confirm.test.ts` with tables in memory, and
 * `passkey-confirm.db.test.ts` with Postgres.
 */
import { randomUUID } from "node:crypto";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";

import { createPasskeyDevice } from "@/test/passkey-device";

const RP = vi.hoisted(() => ({
  id: "app.example.com",
  origin: "https://app.example.com",
  name: "Westara",
}));
const now = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  session: null as null | {
    user: { id: string };
    sid?: string;
    signInAt: number;
  },
  passkeysOn: true,
  twoFactor: false,
  tries: 0,
  maxTries: Number.POSITIVE_INFINITY,
  setIntent: vi.fn(),
}));

const AT_HOME = { origin: RP.origin, rpId: RP.id };

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => {
      const value = now.jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
  }),
}));
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: async () => now.session?.user.id ?? null,
  getSession: async () => now.session,
}));
vi.mock("@/lib/auth/passkey-switch", () => ({
  resolvePasskeysEnabled: async () => now.passkeysOn,
  activePasskeyHost: async () => (now.passkeysOn ? RP : null),
}));
vi.mock("@/lib/demo/demo-mail-actor", () => ({
  demoActorIsBlocked: async () => false,
}));
vi.mock("@/lib/auth/connected-accounts", () => ({
  listConnectedAccounts: vi.fn(),
  clearOauthLinkIntentCookie: vi.fn(),
  setOauthLinkIntentCookie: now.setIntent,
}));
vi.mock("@/lib/auth/throttle", () => {
  class AuthRateLimitError extends Error {}
  return {
    AuthRateLimitError,
    consumeAuthRateLimit: async (scope: string) => {
      if (scope !== "passkey_confirm") return;
      now.tries += 1;
      if (now.tries > now.maxTries) throw new AuthRateLimitError();
    },
  };
});
vi.mock("@/lib/auth/two-factor-throttle", () => ({
  CaptainTwoFactorRateLimitError: class extends Error {},
  assertWithinCaptainTwoFactorRateLimit: async () => undefined,
  recordCaptainTwoFactorAttempt: async () => undefined,
}));
vi.mock("@/lib/auth/two-factor", async () => {
  const { DomainError } = await import("@/lib/api/domain-error-shared");
  class CaptainTwoFactorProofError extends DomainError {}
  return {
    CaptainTwoFactorProofError,
    isCaptainTwoFactorEnabled: async () => now.twoFactor,
    assertCaptainTwoFactorProof: async ({ code }: { code?: string }) => {
      if (!now.twoFactor || code === "123456") return;
      throw new CaptainTwoFactorProofError(
        code ? "INVALID_TWO_FACTOR" : "TWO_FACTOR_REQUIRED",
      );
    },
  };
});

type Device = ReturnType<typeof createPasskeyDevice>;
type DeviceInput = Partial<Parameters<Device["get"]>[0]>;

const people: string[] = [];
const HOUR = 60 * 60_000;

const load = async () => ({
  ...(await import("@/lib/db")),
  ...(await import("@/lib/db/auth-schema")),
  ...(await import("@/lib/db/passkey-schema")),
  ...(await import("@/lib/db/captain-sessions-schema")),
});

async function person(): Promise<string> {
  const { users, withServiceDb } = await load();
  const id = randomUUID();
  await withServiceDb((db) =>
    db.insert(users).values({
      id,
      email: `vitest-confirm-${id}@example.com`,
      emailVerified: new Date(),
    }),
  );
  people.push(id);
  return id;
}

/** A session from an hour ago, like a browser that stayed open. */
async function signIn(userId: string) {
  const { captainSessions, withServiceDb } = await load();
  const sid = randomUUID();
  await withServiceDb((db) =>
    db
      .insert(captainSessions)
      .values({ id: sid, userId, deviceLabel: "vitest" }),
  );
  now.session = { user: { id: userId }, sid, signInAt: Date.now() - HOUR };
  return now.session;
}

async function enrol(userId: string) {
  const { captainPasskeys, withServiceDb } = await load();
  const { passkeyUserHandle } = await import("@/lib/auth/passkeys");
  const device = createPasskeyDevice();
  const challenge = Buffer.from(randomUUID()).toString("base64url");
  const { registrationInfo } = await verifyRegistrationResponse({
    response: device.create({
      ...AT_HOME,
      challenge,
      userHandle: Buffer.from(passkeyUserHandle(userId)).toString("base64url"),
    }) as never,
    expectedChallenge: challenge,
    expectedOrigin: RP.origin,
    expectedRPID: RP.id,
  });
  if (!registrationInfo) throw new Error("no passkey");
  const { credential } = registrationInfo;
  const id = randomUUID();
  await withServiceDb((db) =>
    db.insert(captainPasskeys).values({
      id,
      userId,
      name: "Phone",
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: 0,
      transports: ["internal"],
      createdAt: new Date(),
    }),
  );
  return { id, device };
}

/** Someone with a passkey whose sign-in is too old. */
async function returning() {
  const userId = await person();
  const { id: passkeyId, device } = await enrol(userId);
  return { userId, passkeyId, device, session: await signIn(userId) };
}

const post = (body?: unknown) =>
  new Request(`${RP.origin}/api/settings`, {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** The browser keeps what the server sets. */
function keep(res: Response): string {
  const cookie = res.headers.get("set-cookie") ?? "";
  const [name = "", value = ""] = cookie.split(/[=;]/);
  if (name) now.jar.set(name, value);
  return cookie;
}

async function ask() {
  const { POST } = await import(
    "@/app/api/settings/passkeys/confirm/options/route"
  );
  const res = await POST(post());
  keep(res);
  return res;
}

async function challenge(): Promise<string> {
  const res = await ask();
  expect(res.status).toBe(200);
  const { options } = (await res.json()) as {
    options: { challenge: string };
  };
  return options.challenge;
}

async function answer(response: unknown) {
  const { POST } = await import("@/app/api/settings/passkeys/confirm/route");
  return POST(post({ response }));
}

/** Both calls the dialog makes. `change` is what a dishonest browser sends. */
async function confirm(device: Device, change: DeviceInput = {}) {
  const response = device.get({
    ...AT_HOME,
    challenge: await challenge(),
    ...change,
  });
  const res = await answer(response);
  const cookie = keep(res);
  return { res, response, cookie };
}

/** A change that needs the person: connect Google. */
async function connect(): Promise<number> {
  const { POST } = await import(
    "@/app/api/settings/connected-accounts/link/route"
  );
  return (await POST(post({ provider: "google" }))).status;
}

/** Another one: the first step of adding a passkey. */
async function addPasskey(proof: unknown = {}) {
  const { POST } = await import("@/app/api/settings/passkeys/options/route");
  const res = await POST(post(proof));
  const { code } = (await res.json()) as { code?: string };
  return { status: res.status, code };
}

async function expectRefused(res: Response) {
  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ code: "PASSKEY_NOT_CONFIRMED" });
  expect(res.headers.get("set-cookie")).toBeNull();
  expect(await connect()).toBe(403);
}

const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

export function passkeyConfirmCases() {
  // The first import of the routes is slow. It is not part of any case.
  beforeAll(async () => {
    await import("@/app/api/settings/passkeys/confirm/options/route");
    await import("@/app/api/settings/passkeys/confirm/route");
    await import("@/app/api/settings/passkeys/options/route");
    await import("@/app/api/settings/connected-accounts/link/route");
    await import("@/lib/auth/passkey-sign-in");
  }, 60_000);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    now.jar.clear();
    now.setIntent.mockReset();
    now.passkeysOn = true;
    now.twoFactor = false;
    now.tries = 0;
    now.maxTries = Number.POSITIVE_INFINITY;
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(async () => {
    const { users, verificationTokens, withServiceDb } = await load();
    const { tokensStartingWith } = await import(
      "@/lib/auth/verification-token-cleanup"
    );
    for (const id of people) {
      await withServiceDb((db) => db.delete(users).where(eq(users.id, id)));
      for (const kind of ["confirm", "challenge:confirm", "challenge:register"])
        await withServiceDb((db) =>
          db
            .delete(verificationTokens)
            .where(tokensStartingWith(`passkey-${kind}:${id}:`)),
        );
    }
  });

  it("lets one change through and leaves the session as it is", async () => {
    const { device, session } = await returning();
    const before = { ...session };
    expect(await connect()).toBe(403);
    const { res, cookie } = await confirm(device);
    expect(res.status).toBe(200);
    // The grant is for the server only: no script sees it.
    expect(await res.json()).toEqual({ ok: true });
    expect(cookie).toMatch(
      /^westara\.passkey-confirm=[\w-]{43}; Path=\/api\/settings; Max-Age=300; HttpOnly; SameSite=Strict/,
    );
    expect(now.session).toEqual(before);
    expect(await connect()).toBe(200);
    // Used up, for this change and for every other.
    expect(await connect()).toBe(403);
    expect(await addPasskey()).toMatchObject({
      status: 403,
      code: "RECENT_SIGN_IN_REQUIRED",
    });
    expect(now.setIntent).toHaveBeenCalledOnce();
  });

  it("lets only one of two changes at once through", async () => {
    const { device } = await returning();
    await confirm(device);
    const both = await Promise.all([connect(), connect()]);
    expect(both.sort()).toEqual([200, 403]);
  });

  it("asks for this account's own passkeys only", async () => {
    const { device } = await returning();
    await enrol(await person());
    const res = await ask();
    const { options } = (await res.json()) as { options: unknown };
    expect(options).toMatchObject({
      allowCredentials: [{ id: device.id }],
      userVerification: "required",
      rpId: RP.id,
    });
  });

  it("refuses the passkey of somebody else like an unknown one", async () => {
    const { userId } = await returning();
    const other = await enrol(await person());
    await expectRefused((await confirm(other.device)).res);
    // Not even when the device claims the signed-in account.
    const { passkeyUserHandle } = await import("@/lib/auth/passkeys");
    const userHandle = Buffer.from(passkeyUserHandle(userId)).toString(
      "base64url",
    );
    await expectRefused((await confirm(other.device, { userHandle })).res);
    await expectRefused((await confirm(createPasskeyDevice())).res);
  });

  it("refuses a device that names another account", async () => {
    const { device } = await returning();
    const { passkeyUserHandle } = await import("@/lib/auth/passkeys");
    const userHandle = Buffer.from(passkeyUserHandle(randomUUID())).toString(
      "base64url",
    );
    await expectRefused((await confirm(device, { userHandle })).res);
  });

  it("takes an answer once", async () => {
    const { device } = await returning();
    const { res, response } = await confirm(device);
    expect(res.status).toBe(200);
    expect(await connect()).toBe(200);
    await expectRefused(await answer(response));
  });

  it("refuses an answer after five minutes", async () => {
    const { device } = await returning();
    const asked = await challenge();
    later(5 * 60_000 + 1_000);
    await expectRefused(
      await answer(device.get({ ...AT_HOME, challenge: asked })),
    );
  });

  it("forgets a confirmation after five minutes", async () => {
    const { device } = await returning();
    await confirm(device);
    later(5 * 60_000 + 1_000);
    expect(await connect()).toBe(403);
  });

  it.each([
    ["another website", { origin: "https://app.example.net" }],
    ["another host", { rpId: "example.com" }],
    ["a device that did not check the person", { verified: false }],
  ])("refuses %s", async (_label, change) => {
    const { device } = await returning();
    await expectRefused((await confirm(device, change)).res);
  });

  it("keeps challenges for signing in, adding and confirming apart", async () => {
    const { userId, device } = await returning();
    const { startPasskeySignIn, verifyPasskeySignIn } = await import(
      "@/lib/auth/passkey-sign-in"
    );
    const { startPasskeyRegistration } = await import("@/lib/auth/passkeys");
    const own = await challenge();
    const browserKey = now.jar.get("westara.passkey") ?? "";
    const signIn = await startPasskeySignIn({ browserKey, rp: RP });
    const add = await startPasskeyRegistration({ userId, browserKey, rp: RP });
    for (const wrong of [signIn, add]) {
      await expectRefused(
        await answer(device.get({ ...AT_HOME, challenge: wrong.challenge })),
      );
    }
    const response = device.get({ ...AT_HOME, challenge: own });
    expect(
      await verifyPasskeySignIn({ response, browserKey, rp: RP }),
    ).toBeNull();
    // The try above did not use it up either.
    expect((await answer(response)).status).toBe(200);
  });

  it("ends with the session", async () => {
    const { device, session } = await returning();
    await confirm(device);
    const { captainSessions, withServiceDb } = await load();
    await withServiceDb((db) =>
      db
        .update(captainSessions)
        .set({ revokedAt: new Date() })
        .where(eq(captainSessions.id, session.sid ?? "")),
    );
    expect(await connect()).toBe(403);
  });

  it("does not move to another session or another account", async () => {
    const { userId, device, session } = await returning();
    const asked = await challenge();
    const second = await signIn(userId);
    const response = device.get({ ...AT_HOME, challenge: asked });
    await expectRefused(await answer(response));
    now.session = session;
    keep(await answer(response));
    now.session = second;
    expect(await connect()).toBe(403);
    await signIn(await person());
    expect(await connect()).toBe(403);
    now.session = session;
    expect(await connect()).toBe(200);
  });

  it("does not work without the cookie of the browser that confirmed", async () => {
    const { device } = await returning();
    await confirm(device);
    now.jar.delete("westara.passkey-confirm");
    expect(await connect()).toBe(403);
  });

  it("does not take the place of the code when two-factor is on", async () => {
    const { device } = await returning();
    now.twoFactor = true;
    expect((await confirm(device)).res.status).toBe(200);
    expect(await addPasskey()).toMatchObject({ code: "TWO_FACTOR_REQUIRED" });
    const wrong = await addPasskey({ totpCode: "000000" });
    expect(wrong).toMatchObject({ code: "INVALID_TWO_FACTOR" });
    // A mistyped code does not cost the confirmation. The right one uses it.
    expect((await addPasskey({ totpCode: "123456" })).status).toBe(200);
    expect(await addPasskey({ totpCode: "123456" })).toMatchObject({
      code: "RECENT_SIGN_IN_REQUIRED",
    });
  });

  it("is not there without a passkey, without a session row, or while paused", async () => {
    const { getPasskeySettings } = await import("@/lib/auth/passkey-settings");
    const unavailable = async (userId: string) => {
      const res = await ask();
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ code: "PASSKEY_UNAVAILABLE" });
      expect((await getPasskeySettings(userId)).canConfirm).toBe(false);
    };
    const without = await person();
    await signIn(without);
    await unavailable(without);

    const { userId, device, session } = await returning();
    expect((await getPasskeySettings(userId)).canConfirm).toBe(true);
    now.session = { ...session, sid: undefined };
    await unavailable(userId);

    now.session = session;
    await confirm(device);
    now.passkeysOn = false;
    await unavailable(userId);
    const res = await answer(device.get({ ...AT_HOME, challenge: "x" }));
    expect(res.status).toBe(404);
    // One from right before the switch was used ends as well.
    expect(await connect()).toBe(403);
  });

  it("ends when a passkey is removed", async () => {
    const { userId, passkeyId, device } = await returning();
    const { removePasskey } = await import("@/lib/auth/passkeys");
    await confirm(device);
    await removePasskey({ userId, passkeyId });
    expect(await connect()).toBe(403);
  });

  it("gives nothing for a passkey that went away during the check", async () => {
    const { userId, passkeyId, session } = await returning();
    const { issuePasskeyConfirmGrant } = await import(
      "@/lib/auth/passkey-challenge"
    );
    const who = { userId, sid: session.sid ?? "" };
    const give = () =>
      issuePasskeyConfirmGrant(who, { id: passkeyId, counter: 1 });
    expect(await give()).toEqual(expect.any(String));
    const { removePasskey } = await import("@/lib/auth/passkeys");
    await removePasskey({ userId, passkeyId });
    expect(await give()).toBeNull();
  });

  it("is closed to a disabled account", async () => {
    const { userId, device } = await returning();
    const { users, withServiceDb } = await load();
    const { DISABLED_PASSWORD_HASH_PREFIX } = await import(
      "@/lib/auth/account-disabled-shared"
    );
    await withServiceDb((db) =>
      db
        .update(users)
        .set({ passwordHash: `${DISABLED_PASSWORD_HASH_PREFIX}x` })
        .where(eq(users.id, userId)),
    );
    await expectRefused((await confirm(device)).res);
  });

  it("counts every try, right or wrong", async () => {
    const { device } = await returning();
    now.maxTries = 3;
    await confirm(createPasskeyDevice());
    const asked = await challenge();
    const res = await answer(device.get({ ...AT_HOME, challenge: asked }));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "RATE_LIMITED" });
    expect(await connect()).toBe(403);
  });

  it("is closed without a session", async () => {
    now.session = null;
    expect((await ask()).status).toBe(401);
    expect((await answer({})).status).toBe(401);
  });
}
