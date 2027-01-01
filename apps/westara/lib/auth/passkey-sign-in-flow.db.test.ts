/**
 * From the device's answer to a signed-in browser: the real routes, the real
 * NextAuth core and the real tables. Skips when DATABASE_URL is unset.
 */
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { decode } from "next-auth/jwt";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createPasskeyDevice } from "@/test/passkey-device";

const browser = vi.hoisted(() => new Map<string, string>());
const ops = vi.hoisted(() => ({ passkeys: true }));

// The switch only. Writing the shared settings row would reach other tests.
vi.mock("@/lib/ops/platform-policy", async (original) => ({
  ...(await original<typeof import("@/lib/ops/platform-policy")>()),
  policyPasskeysEnabled: () => ops.passkeys,
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => {
      const value = browser.get(name);
      return value === undefined ? undefined : { name, value };
    },
    getAll: () => [],
    set: () => undefined,
    delete: () => undefined,
  }),
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const ORIGIN = "https://app.example.com";
const SECRET = "vitest-passkey-flow-secret";
const RUN = `vitest-passkeyflow-${randomUUID()}`;
const RP = { id: "app.example.com", origin: ORIGIN, name: "Westara" };

type Answer = {
  redirect?: string;
  cookies?: { name: string; value: string }[];
};

async function spend(providerId: string, body: Record<string, string>) {
  const { getAuthOptions } = await import("@/lib/auth/config");
  const options = getAuthOptions();
  // NextAuth's own core. Not in the package's exports, so load the file.
  const load = createRequire(import.meta.url);
  const root = path.dirname(load.resolve("next-auth"));
  const { AuthHandler } = load(path.join(root, "core/index.js")) as {
    AuthHandler: (input: unknown) => Promise<Answer>;
  };
  const csrf = "c".repeat(64);
  const hash = createHash("sha256").update(`${csrf}${SECRET}`).digest("hex");
  const answer = await AuthHandler({
    options,
    req: {
      method: "POST",
      headers: {},
      cookies: {
        [options.cookies?.csrfToken?.name ?? "__Host-next-auth.csrf-token"]:
          `${csrf}|${hash}`,
      },
      query: {},
      body: { csrfToken: csrf, callbackUrl: "/bridge", ...body },
      action: "callback",
      providerId,
      origin: ORIGIN,
    },
  });
  const session = (answer.cookies ?? []).find((cookie) =>
    cookie.name.endsWith("session-token"),
  )?.value;
  return session ? await decode({ token: session, secret: SECRET }) : null;
}

describe.skipIf(!hasDb)("signing in with a passkey", () => {
  const people: string[] = [];

  beforeAll(() => {
    vi.stubEnv("NEXTAUTH_SECRET", SECRET);
    vi.stubEnv("AUTH_SECRET", SECRET);
    vi.stubEnv("NEXTAUTH_URL", ORIGIN);
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    const { withServiceDb } = await import("@/lib/db");
    const { users } = await import("@/lib/db/auth-schema");
    if (people.length === 0) return;
    await withServiceDb((db) =>
      db.delete(users).where(inArray(users.id, people)),
    );
  });

  async function withPasskey(twoFactor: boolean) {
    const { withServiceDb } = await import("@/lib/db");
    const { users } = await import("@/lib/db/auth-schema");
    const { captainTotp } = await import("@/lib/db/two-factor-schema");
    const { finishPasskeyRegistration, startPasskeyRegistration } =
      await import("@/lib/auth/passkeys");
    const { passkeyBrowserKey } = await import("@/lib/auth/passkey-challenge");
    const email = `${RUN}-${people.length}@example.com`;
    const [user] = await withServiceDb((db) =>
      db
        .insert(users)
        .values({ email, emailVerified: new Date() })
        .returning({ id: users.id }),
    );
    if (!user) throw new Error("no user");
    people.push(user.id);
    if (twoFactor) {
      await withServiceDb((db) =>
        db.insert(captainTotp).values({
          userId: user.id,
          secretEnc: "enc:v1:synthetic",
          enabledAt: new Date(),
        }),
      );
    }
    const device = createPasskeyDevice();
    const browserKey = passkeyBrowserKey(undefined);
    const options = await startPasskeyRegistration({
      userId: user.id,
      browserKey,
      rp: RP,
    });
    await finishPasskeyRegistration({
      userId: user.id,
      name: "Phone",
      response: device.create({
        challenge: options.challenge,
        origin: ORIGIN,
        rpId: RP.id,
        userHandle: options.user.id,
      }),
      browserKey,
      rp: RP,
    });
    return { userId: user.id, email, device };
  }

  /** The two calls the sign-in page makes, with the browser's cookie. */
  async function tokenFor(device: ReturnType<typeof createPasskeyDevice>) {
    const { POST: options } = await import(
      "@/app/api/auth/passkey/options/route"
    );
    const { POST: verify } = await import(
      "@/app/api/auth/passkey/verify/route"
    );
    browser.clear();
    const asked = await options(
      new Request(`${ORIGIN}/api/auth/passkey/options`, { method: "POST" }),
    );
    const cookie = asked.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly; SameSite=Strict; Secure$/);
    browser.set("westara.passkey", cookie.split(/[=;]/)[1] ?? "");
    const { options: ask } = (await asked.json()) as {
      options: { challenge: string; allowCredentials?: unknown[] };
    };
    // Nothing about any account goes out before the device has answered.
    expect(ask.allowCredentials ?? []).toEqual([]);
    const answered = await verify(
      new Request(`${ORIGIN}/api/auth/passkey/verify`, {
        method: "POST",
        body: JSON.stringify({
          response: device.get({
            challenge: ask.challenge,
            origin: ORIGIN,
            rpId: RP.id,
          }),
        }),
      }),
    );
    expect(answered.status).toBe(200);
    return ((await answered.json()) as { token: string }).token;
  }

  it.each([
    [true, "on"],
    [false, "off"],
  ])("opens a full session with two-factor on = %s", async (twoFactor) => {
    const { userId, device } = await withPasskey(twoFactor);
    const token = await tokenFor(device);
    const claims = await spend("passkey", { token });
    expect(claims).toMatchObject({
      sub: userId,
      twoFactorEnabled: twoFactor,
      twoFactorSatisfied: true,
      signInProvider: "passkey",
      tokenVersion: 0,
    });
    // Listed under "Active sessions", like every other sign-in.
    const { withServiceDb } = await import("@/lib/db");
    const { captainSessions } = await import(
      "@/lib/db/captain-sessions-schema"
    );
    const sessions = await withServiceDb((db) =>
      db
        .select({ id: captainSessions.id })
        .from(captainSessions)
        .where(eq(captainSessions.userId, userId)),
    );
    expect(sessions.map((row) => row.id)).toEqual([claims?.sid]);

    expect(await spend("passkey", { token })).toBeNull();
  });

  it("opens nothing once Ops turned passkeys off, even with a token", async () => {
    const { device } = await withPasskey(false);
    const token = await tokenFor(device);
    ops.passkeys = false;
    try {
      expect(await spend("passkey", { token })).toBeNull();
    } finally {
      ops.passkeys = true;
    }
    // The passkey itself is still there.
    const next = await tokenFor(device);
    expect(await spend("passkey", { token: next })).not.toBeNull();
  });

  it("still asks everyone else for the code", async () => {
    const { withServiceDb } = await import("@/lib/db");
    const { users } = await import("@/lib/db/auth-schema");
    const { hashPassword } = await import("@/lib/auth/password");
    const { userId, email } = await withPasskey(true);
    const password = "synthetic-password-1";
    const passwordHash = await hashPassword(password);
    await withServiceDb((db) =>
      db.update(users).set({ passwordHash }).where(eq(users.id, userId)),
    );
    expect(await spend("credentials", { email, password })).toMatchObject({
      sub: userId,
      twoFactorEnabled: true,
      twoFactorSatisfied: false,
    });
  });

  it("opens nothing for a made-up token, or one in the wrong place", async () => {
    const { device, email } = await withPasskey(false);
    expect(await spend("passkey", { token: "x".repeat(43) })).toBeNull();
    const token = await tokenFor(device);
    expect(await spend("credentials", { email, password: token })).toBeNull();
    expect(await spend("passkey", { token })).not.toBeNull();
  });
});
