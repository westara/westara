/**
 * Passkeys against the real tables and the real WebAuthn checks, with a
 * software device. Skips when DATABASE_URL is unset. Synthetic people only.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { DISABLED_PASSWORD_HASH_PREFIX } from "@/lib/auth/account-disabled-shared";
import {
  consumePasskeyChallenge,
  passkeyBrowserKey,
} from "@/lib/auth/passkey-challenge";
import type { PasskeyRelyingParty } from "@/lib/auth/passkey-relying-party";
import {
  PASSKEY_CHALLENGE_TTL_MS,
  PASSKEYS_PER_CAPTAIN_MAX,
} from "@/lib/auth/passkey-shared";
import {
  redeemPasskeySignIn,
  startPasskeySignIn,
  verifyPasskeySignIn,
} from "@/lib/auth/passkey-sign-in";
import {
  finishPasskeyRegistration,
  listPasskeys,
  passkeyUserHandle,
  removePasskey,
  renamePasskey,
  startPasskeyRegistration,
} from "@/lib/auth/passkeys";
import { withServiceDb } from "@/lib/db";
import { users, verificationTokens } from "@/lib/db/auth-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";
import { resetDeploymentModeCacheForTests } from "@/lib/deployment/mode";
import { createPasskeyDevice } from "@/test/passkey-device";

const hasPasskey = async (userId: string) =>
  (await listPasskeys(userId)).length > 0;

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const RUN = `vitest-passkey-${randomUUID()}`;
const RP: PasskeyRelyingParty = {
  id: "app.example.com",
  origin: "https://app.example.com",
  name: "Westara",
};
const AT_HOME = { origin: RP.origin, rpId: RP.id };

const people: string[] = [];

async function person(
  values: Partial<typeof users.$inferInsert> = {},
): Promise<string> {
  const [row] = await withServiceDb((db) =>
    db
      .insert(users)
      .values({
        email: `${RUN}-${people.length}@example.com`,
        emailVerified: new Date(),
        ...values,
      })
      .returning({ id: users.id }),
  );
  if (!row) throw new Error("no user");
  people.push(row.id);
  return row.id;
}

type Device = ReturnType<typeof createPasskeyDevice>;
type DeviceInput = Partial<Parameters<Device["get"]>[0]>;

/** Adds a passkey the way the settings page does. */
async function enrol(userId: string, change: DeviceInput = {}) {
  const device = createPasskeyDevice();
  const browserKey = passkeyBrowserKey(undefined);
  const options = await startPasskeyRegistration({
    userId,
    browserKey,
    rp: RP,
  });
  const response = device.create({
    ...AT_HOME,
    challenge: options.challenge,
    userHandle: options.user.id,
    ...change,
  });
  const finish = (over: { userId?: string; browserKey?: string } = {}) =>
    finishPasskeyRegistration({
      userId,
      name: "Phone",
      response,
      browserKey,
      rp: RP,
      ...over,
    });
  return { device, options, finish };
}

async function withPasskey(values?: Partial<typeof users.$inferInsert>) {
  const userId = await person(values);
  const { device, finish } = await enrol(userId);
  const passkey = await finish();
  return { userId, device, passkey };
}

/** One try on the sign-in page. `change` is what a dishonest browser sends. */
async function trySignIn(device: Device, change: DeviceInput = {}) {
  const browserKey = passkeyBrowserKey(undefined);
  const { challenge } = await startPasskeySignIn({ browserKey, rp: RP });
  const response = device.get({ ...AT_HOME, challenge, ...change });
  const verify = (key: string | undefined = browserKey) =>
    verifyPasskeySignIn({ response, browserKey: key, rp: RP });
  return { verify, browserKey };
}

function deploy(mode: "saas" | "sovereign") {
  vi.stubEnv("DEPLOYMENT_MODE", mode);
  resetDeploymentModeCacheForTests();
}

const signIn = async (device: Device, change?: DeviceInput) =>
  (await trySignIn(device, change)).verify();

describe.skipIf(!hasDb)("passkeys", () => {
  beforeAll(() => {
    vi.stubEnv("NEXTAUTH_SECRET", "vitest-passkey-secret");
    deploy("saas");
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    resetDeploymentModeCacheForTests();
    if (people.length === 0) return;
    // Leftover challenges expire and go with the next one that is stored.
    await withServiceDb((db) =>
      db.delete(users).where(inArray(users.id, people)),
    );
  });

  describe("signing in", () => {
    it("lets the owner in, once per answer and once per token", async () => {
      const { userId, device } = await withPasskey();
      const { verify } = await trySignIn(device);
      const token = await verify();
      expect(token).toMatch(/^[\w-]{43}$/);
      expect(await verify()).toBeNull();

      expect(await redeemPasskeySignIn(token)).toMatchObject({ id: userId });
      expect(await redeemPasskeySignIn(token)).toBeNull();
      const [passkey] = await listPasskeys(userId);
      expect(passkey?.lastUsedAt).not.toBeNull();
    });

    it("lets only one of two equal requests win", async () => {
      const { device } = await withPasskey();
      const { verify } = await trySignIn(device);
      const answers = await Promise.all([verify(), verify()]);
      expect(answers.filter(Boolean)).toHaveLength(1);
    });

    it.each<[string, DeviceInput]>([
      ["another site", { origin: "https://app.example.com.evil.test" }],
      ["another port", { origin: "https://app.example.com:8443" }],
      ["a sibling host", { origin: "https://www.example.com" }],
      ["another RP ID", { rpId: "example.com" }],
      ["a device that did not check the person", { verified: false }],
      ["a challenge we never sent", { challenge: "bm90LW91cnM" }],
      ["no account named", { userHandle: "" }],
    ])("refuses %s", async (_what, change) => {
      const { device } = await withPasskey();
      expect(await signIn(device, change)).toBeNull();
      // Same device, honest browser: still works.
      expect(await signIn(device)).toBeTruthy();
    });

    it("refuses another browser and a browser without its cookie", async () => {
      const { device } = await withPasskey();
      const { verify, browserKey } = await trySignIn(device);
      expect(await verify(passkeyBrowserKey(undefined))).toBeNull();
      expect(
        await verifyPasskeySignIn({
          response: device.get({ ...AT_HOME, challenge: "x" }),
          browserKey: undefined,
          rp: RP,
        }),
      ).toBeNull();
      expect(await verify(browserKey)).toBeTruthy();
    });

    it("refuses an expired challenge and an expired token", async () => {
      const { device } = await withPasskey();
      const { verify } = await trySignIn(device);
      const token = await signIn(device);
      vi.useFakeTimers({
        now: Date.now() + PASSKEY_CHALLENGE_TTL_MS + 1_000,
        toFake: ["Date"],
      });
      expect(await verify()).toBeNull();
      expect(await redeemPasskeySignIn(token)).toBeNull();
    });

    it("refuses an unknown passkey, and one that was removed", async () => {
      expect(await signIn(createPasskeyDevice())).toBeNull();
      const { userId, device, passkey } = await withPasskey();
      await removePasskey({ userId, passkeyId: passkey.id });
      expect(await signIn(device)).toBeNull();
    });

    it("refuses a passkey that names somebody else's account", async () => {
      const victim = await person();
      const { device } = await withPasskey();
      expect(
        await signIn(device, {
          userHandle: Buffer.from(passkeyUserHandle(victim)).toString(
            "base64url",
          ),
        }),
      ).toBeNull();
    });

    it("refuses another device's signature under a known passkey id", async () => {
      const { device } = await withPasskey();
      const stranger = createPasskeyDevice();
      const { browserKey } = await trySignIn(device);
      const { challenge } = await startPasskeySignIn({ browserKey, rp: RP });
      const honest = device.get({ ...AT_HOME, challenge });
      const forged = stranger.get({ ...AT_HOME, challenge });
      const response = {
        ...honest,
        response: {
          ...honest.response,
          signature: forged.response.signature,
        },
      };
      expect(
        await verifyPasskeySignIn({ response, browserKey, rp: RP }),
      ).toBeNull();
    });

    it("never locks out a device whose counter stays 0", async () => {
      const { device } = await withPasskey();
      for (let i = 0; i < 3; i += 1) {
        expect(await signIn(device, { counter: 0 })).toBeTruthy();
      }
    });

    it("refuses a counter that goes back, as a copied key would", async () => {
      const { device } = await withPasskey();
      expect(await signIn(device, { counter: 7 })).toBeTruthy();
      expect(await signIn(device, { counter: 7 })).toBeNull();
      expect(await signIn(device, { counter: 8 })).toBeTruthy();
    });

    it("refuses a disabled account, also between the two halves", async () => {
      const { userId, device } = await withPasskey();
      const token = await signIn(device);
      await withServiceDb((db) =>
        db
          .update(users)
          .set({ passwordHash: `${DISABLED_PASSWORD_HASH_PREFIX}x` })
          .where(eq(users.id, userId)),
      );
      expect(await redeemPasskeySignIn(token)).toBeNull();
      expect(await signIn(device)).toBeNull();
    });

    it("refuses a passkey removed between the two halves", async () => {
      const { userId, device, passkey } = await withPasskey();
      const token = await signIn(device);
      await removePasskey({ userId, passkeyId: passkey.id });
      expect(await redeemPasskeySignIn(token)).toBeNull();
    });

    it("asks for a confirmed address on Westara Cloud only", async () => {
      const { userId, device } = await withPasskey();
      await withServiceDb((db) =>
        db
          .update(users)
          .set({ emailVerified: null })
          .where(eq(users.id, userId)),
      );
      expect(await signIn(device)).toBeNull();
      deploy("sovereign");
      try {
        expect(await signIn(device)).toBeTruthy();
      } finally {
        deploy("saas");
      }
    });

    it("takes nothing else that sits in the same table", async () => {
      const token = randomUUID().replaceAll("-", "").padEnd(43, "t");
      await withServiceDb((db) =>
        db.insert(verificationTokens).values({
          identifier: `${RUN}@example.com`,
          token,
          expires: new Date(Date.now() + 60_000),
        }),
      );
      for (const wrong of [token, "", null, undefined, 1, {}]) {
        expect(await redeemPasskeySignIn(wrong)).toBeNull();
      }
      const left = await withServiceDb((db) =>
        db
          .delete(verificationTokens)
          .where(eq(verificationTokens.token, token))
          .returning(),
      );
      expect(left).toHaveLength(1);
    });
  });

  describe("adding", () => {
    it("stores a public key and a name, no address", async () => {
      const { userId, device } = await withPasskey();
      expect(await hasPasskey(userId)).toBe(true);
      expect(await listPasskeys(userId)).toMatchObject([
        { name: "Phone", lastUsedAt: null },
      ]);
      const [row] = await withServiceDb((db) =>
        db
          .select()
          .from(captainPasskeys)
          .where(eq(captainPasskeys.userId, userId)),
      );
      expect(row).toMatchObject({ credentialId: device.id, counter: 0 });
    });

    it("asks the device for a stored passkey with a check of the person", async () => {
      const { userId, device } = await withPasskey();
      const { options } = await enrol(userId);
      expect(options.rp.id).toBe(RP.id);
      expect(options.attestation).toBe("none");
      expect(options.authenticatorSelection).toMatchObject({
        residentKey: "required",
        userVerification: "required",
      });
      expect(options.excludeCredentials?.map((c) => c.id)).toEqual([device.id]);
    });

    it.each<[string, DeviceInput]>([
      ["another site", { origin: "https://evil.test" }],
      ["another RP ID", { rpId: "evil.test" }],
      ["a device that did not check the person", { verified: false }],
      ["a challenge we never sent", { challenge: "bm90LW91cnM" }],
    ])("refuses %s", async (_what, change) => {
      const userId = await person();
      const { finish } = await enrol(userId, change);
      await expect(finish()).rejects.toThrow("PASSKEY_INVALID");
      expect(await hasPasskey(userId)).toBe(false);
    });

    it("refuses a reused challenge, another person and another browser", async () => {
      const userId = await person();
      const other = await person();
      const { finish } = await enrol(userId);
      await expect(finish({ userId: other })).rejects.toThrow(
        "PASSKEY_INVALID",
      );
      await expect(
        finish({ browserKey: passkeyBrowserKey(undefined) }),
      ).rejects.toThrow("PASSKEY_INVALID");
      await finish();
      await expect(finish()).rejects.toThrow("PASSKEY_INVALID");
      expect(await listPasskeys(userId)).toHaveLength(1);
      expect(await hasPasskey(other)).toBe(false);
    });

    it("does not take a sign-in challenge for adding", async () => {
      const userId = await person();
      const browserKey = passkeyBrowserKey(undefined);
      const { challenge } = await startPasskeySignIn({ browserKey, rp: RP });
      expect(
        await consumePasskeyChallenge({
          challenge,
          purpose: { kind: "register", userId },
          browserKey,
        }),
      ).toBe(false);
    });

    it("never moves a passkey from one account to another", async () => {
      const { userId, device } = await withPasskey();
      const other = await person();
      const browserKey = passkeyBrowserKey(undefined);
      const options = await startPasskeyRegistration({
        userId: other,
        browserKey,
        rp: RP,
      });
      await expect(
        finishPasskeyRegistration({
          userId: other,
          name: "Copy",
          response: device.create({
            ...AT_HOME,
            challenge: options.challenge,
            userHandle: options.user.id,
          }),
          browserKey,
          rp: RP,
        }),
      ).rejects.toThrow("PASSKEY_INVALID");
      expect(await listPasskeys(userId)).toHaveLength(1);
      expect(await hasPasskey(other)).toBe(false);
    });

    it("stops at the limit, also for a challenge handed out before", async () => {
      const userId = await person();
      const { finish } = await enrol(userId);
      await withServiceDb((db) =>
        db.insert(captainPasskeys).values(
          Array.from({ length: PASSKEYS_PER_CAPTAIN_MAX }, (_, i) => ({
            userId,
            name: `Key ${i}`,
            credentialId: `${RUN}-${userId}-${i}`,
            publicKey: "AA",
          })),
        ),
      );
      await expect(finish()).rejects.toThrow("PASSKEY_LIMIT");
      await expect(enrol(userId)).rejects.toThrow("PASSKEY_LIMIT");
    });
  });

  describe("managing", () => {
    it("renames and removes only the owner's passkey", async () => {
      const { userId, passkey } = await withPasskey();
      const other = await person();
      const id = passkey.id;
      expect(
        await renamePasskey({ userId: other, passkeyId: id, name: "Mine" }),
      ).toBe(false);
      expect(await removePasskey({ userId: other, passkeyId: id })).toBeNull();
      expect(await listPasskeys(userId)).toMatchObject([{ name: "Phone" }]);

      expect(await renamePasskey({ userId, passkeyId: id, name: "Desk" })).toBe(
        true,
      );
      expect(await removePasskey({ userId, passkeyId: id })).toBe("Desk");
      expect(await hasPasskey(userId)).toBe(false);
    });

    it("goes with the account", async () => {
      const { userId, device } = await withPasskey();
      await withServiceDb((db) => db.delete(users).where(eq(users.id, userId)));
      expect(await hasPasskey(userId)).toBe(false);
      expect(await signIn(device)).toBeNull();
    });
  });
});
