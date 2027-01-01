/**
 * A new sign-in email counts only after its link was opened by the account's
 * own person. Real tables, real password check, no email leaves. Skips when
 * DATABASE_URL is unset. Synthetic people only.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray, like, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { changeCaptainPassword } from "@/lib/auth/account-security";
import { setOauthLinkIntentCookie } from "@/lib/auth/connected-accounts";
import { verifyCaptainCredentials } from "@/lib/auth/credentials";
import {
  cancelEmailChange,
  confirmEmailChange,
  pendingEmailChange,
  readEmailChangeLink,
  requestEmailChange,
  resendEmailChange,
} from "@/lib/auth/email-change";
import { dropUnprovenPassword } from "@/lib/auth/email-link-account";
import {
  createEmailVerificationToken,
  verifyEmailToken,
} from "@/lib/auth/email-verification";
import { evaluateOauthSignIn } from "@/lib/auth/oauth-sign-in-policy";
import { hashPassword } from "@/lib/auth/password";
import { deleteOpenEmailChange } from "@/lib/auth/verification-token-cleanup";
import {
  findMcpTokenByRaw,
  insertMcpToken,
  upsertMcpGrant,
} from "@/lib/captain/mcp/mcp-oauth-store";
import { hashMcpToken } from "@/lib/captain/mcp/mcp-token-crypto";
import { deleteCaptainAccount } from "@/lib/captain/profile/account-delete";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { accountsAuth, users, verificationTokens } from "@/lib/db/auth-schema";
import { captainSessions } from "@/lib/db/captain-sessions-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";
import { deleteOpsOwnerAccount } from "@/lib/ops/tenant-delete";
import { confirmedOnce, HERE, NOT_HERE } from "@/test/recent-person";

const letters = vi.hoisted(() => ({
  sent: [] as Array<{ email: string; token: string }>,
  notices: [] as string[],
  works: true,
}));
vi.mock("@/lib/auth/email-change-letters", () => ({
  sendEmailChangeLink: async (input: { email: string; token: string }) => {
    if (letters.works) letters.sent.push(input);
    return letters.works;
  },
  scheduleEmailChangeNotice: (input: { newEmail: string }) =>
    letters.notices.push(input.newEmail),
}));
const billing = vi.hoisted(() => ({
  moves: [] as Array<{ userId: string; previousEmail: string }>,
  works: true,
}));
vi.mock("@/lib/billing/stripe-customer-email", () => ({
  moveStripeCustomerEmail: async (input: (typeof billing.moves)[number]) => {
    billing.moves.push(input);
    if (!billing.works) throw new Error("Stripe is down");
  },
}));
vi.mock("@/lib/deployment/mode", async (original) => ({
  ...(await original<typeof import("@/lib/deployment/mode")>()),
  isSaaS: () => true,
  getDeploymentMode: () => "saas",
}));
vi.mock("next/cache", async (original) => ({
  ...(await original<typeof import("next/cache")>()),
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  updateTag: () => undefined,
}));
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { name, value: jar.get(name) } : undefined,
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (cookie: { name: string; value: string }) =>
      jar.set(cookie.name, cookie.value),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next-auth/jwt", async (original) => ({
  ...(await original<typeof import("next-auth/jwt")>()),
  getToken: async () => null,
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

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const PASSWORD = "vitest-pass-1234";

describe.skipIf(!hasDb)("changing the sign-in email", () => {
  const ids: string[] = [];
  let run = "";
  let userId = "";
  let oldEmail = "";
  let newEmail = "";

  async function account(
    input: { email?: string; password?: boolean } = {},
  ): Promise<string> {
    const passwordHash =
      input.password === false ? null : await hashPassword(PASSWORD);
    const [row] = await withServiceDb((db) =>
      db
        .insert(users)
        .values({
          email: input.email ?? `vitest-${randomUUID()}@example.com`,
          emailVerified: new Date(),
          passwordHash,
        })
        .returning({ id: users.id }),
    );
    if (!row) throw new Error("expected a row");
    ids.push(row.id);
    return row.id;
  }

  const read = async (id = userId) => {
    const [row] = await withServiceDb((db) =>
      db.select().from(users).where(eq(users.id, id)),
    );
    if (!row) throw new Error("expected a row");
    return row;
  };

  /** Asks for the change and returns the token from the letter. */
  async function ask(email = newEmail): Promise<string> {
    await requestEmailChange({
      userId,
      newEmail: email,
      currentPassword: PASSWORD,
      person: NOT_HERE,
    });
    return letters.sent.at(-1)?.token ?? "";
  }

  const withPassword = (token: string, password = PASSWORD) =>
    confirmEmailChange({ token, password, session: null });

  async function browser(): Promise<string> {
    const sid = randomUUID();
    await withServiceDb((db) =>
      db
        .insert(captainSessions)
        .values({ id: sid, userId, deviceLabel: "vitest" }),
    );
    return sid;
  }

  const signedOut = async (sid: string) => {
    const [row] = await withServiceDb((db) =>
      db
        .select({ revokedAt: captainSessions.revokedAt })
        .from(captainSessions)
        .where(eq(captainSessions.id, sid)),
    );
    return row?.revokedAt != null;
  };

  beforeEach(async () => {
    jar.clear();
    letters.sent.length = 0;
    letters.notices.length = 0;
    letters.works = true;
    run = randomUUID();
    oldEmail = `vitest-old-${run}@example.com`;
    newEmail = `vitest-new-${run}@example.com`;
    userId = await account({ email: oldEmail });
  });
  afterAll(async () => {
    if (ids.length === 0) return;
    await withServiceDb(async (db) => {
      await db.delete(users).where(inArray(users.id, ids));
      for (const id of ids) {
        await db
          .delete(verificationTokens)
          .where(like(verificationTokens.identifier, `email-change%:${id}:%`));
      }
    });
  });

  describe("asking", () => {
    it("changes nothing yet and tells both addresses", async () => {
      await ask(`  ${newEmail.toUpperCase()} `);
      expect((await read()).email).toBe(oldEmail);
      expect((await read()).emailVerified).not.toBeNull();
      expect(await verifyCaptainCredentials(oldEmail, PASSWORD)).toMatchObject({
        id: userId,
      });
      expect(await verifyCaptainCredentials(newEmail, PASSWORD)).toBeNull();
      expect(await pendingEmailChange(userId)).toBe(newEmail);
      expect(letters.sent.map((l) => l.email)).toEqual([newEmail]);
      expect(letters.notices).toEqual([newEmail]);
    });

    it("needs the password", async () => {
      const wrong = { userId, newEmail, person: HERE };
      await expect(
        requestEmailChange({ ...wrong, currentPassword: "nope" }),
      ).rejects.toThrow("INVALID_CURRENT_PASSWORD");
      await expect(requestEmailChange(wrong)).rejects.toThrow(
        "INVALID_CURRENT_PASSWORD",
      );
      expect(letters.sent).toEqual([]);
      expect(await pendingEmailChange(userId)).toBeNull();
    });

    it("needs a fresh sign-in where there is no password", async () => {
      const id = await account({ password: false });
      const input = { userId: id, newEmail };
      await expect(
        requestEmailChange({ ...input, person: NOT_HERE }),
      ).rejects.toThrow("RECENT_SIGN_IN_REQUIRED");
      await expect(
        requestEmailChange({ ...input, person: HERE }),
      ).resolves.toEqual({ pendingEmail: newEmail });
    });

    it("takes one confirmation per change, and none for a mistake", async () => {
      const id = await account({ password: false });
      const taken = `vitest-taken-${run}@example.com`;
      await account({ email: taken });
      const person = confirmedOnce();
      const input = { userId: id, person };
      await expect(
        requestEmailChange({ ...input, newEmail: taken }),
      ).rejects.toThrow("EMAIL_EXISTS");
      expect(person.left).toBe(1);
      await requestEmailChange({ ...input, newEmail });
      expect(person.left).toBe(0);
      await expect(requestEmailChange({ ...input, newEmail })).rejects.toThrow(
        "RECENT_SIGN_IN_REQUIRED",
      );
    });

    it("refuses the same address and somebody else's", async () => {
      await expect(ask(oldEmail)).rejects.toThrow("EMAIL_UNCHANGED");
      await account({ email: newEmail });
      await expect(ask()).rejects.toThrow("EMAIL_EXISTS");
    });

    it("leaves nothing waiting when the letter cannot be sent", async () => {
      letters.works = false;
      await expect(ask()).rejects.toThrow("EMAIL_SEND_FAILED");
      expect(await pendingEmailChange(userId)).toBeNull();
      expect(letters.notices).toEqual([]);
    });
  });

  describe("opening the link", () => {
    it("does nothing by itself", async () => {
      const token = await ask();
      for (let i = 0; i < 3; i += 1) {
        expect(await readEmailChangeLink(token)).toMatchObject({
          state: "open",
          userId,
          email: newEmail,
          hasPassword: true,
        });
      }
      expect((await read()).email).toBe(oldEmail);
    });

    it("moves the account with the right password", async () => {
      const token = await ask();
      expect(await withPassword(token)).toMatchObject({ kind: "confirmed" });
      expect(await read()).toMatchObject({
        email: newEmail,
        emailVerifiedByLink: true,
      });
      expect(await verifyCaptainCredentials(newEmail, PASSWORD)).toMatchObject({
        id: userId,
      });
      expect(await verifyCaptainCredentials(oldEmail, PASSWORD)).toBeNull();
      expect(await pendingEmailChange(userId)).toBeNull();
      expect(await readEmailChangeLink(token)).toMatchObject({ state: "done" });
    });

    it("tells Stripe only once the address is confirmed", async () => {
      billing.moves.length = 0;
      await cancelEmailChange(userId);
      const token = await ask();
      await withPassword(token, "a guess");
      expect(billing.moves).toEqual([]);
      await withPassword(token);
      await vi.waitFor(() =>
        expect(billing.moves).toEqual([{ userId, previousEmail: oldEmail }]),
      );
    });

    it("moves the account while Stripe is down", async () => {
      billing.works = false;
      try {
        const token = await ask();
        expect(await withPassword(token)).toMatchObject({ kind: "confirmed" });
        expect((await read()).email).toBe(newEmail);
      } finally {
        billing.works = true;
      }
    });

    // The address had a typo and the letter reached a stranger.
    it("gives a stranger nothing", async () => {
      const token = await ask();
      const stranger = await account();
      expect(await confirmEmailChange({ token, session: null })).toEqual({
        kind: "password_required",
      });
      expect(
        await confirmEmailChange({
          token,
          session: { userId: stranger, sid: null },
        }),
      ).toEqual({ kind: "password_required" });
      expect(await withPassword(token, "a guess")).toEqual({
        kind: "wrong_password",
      });
      expect((await read()).email).toBe(oldEmail);
      // Nor does a sign-in at the new address reach the account.
      expect(await dropUnprovenPassword(newEmail)).toBe(false);
      expect((await read()).passwordHash).not.toBeNull();
      // The right person can still use it.
      expect(await withPassword(token)).toMatchObject({ kind: "confirmed" });
    });

    it("keeps this browser signed in and signs the others out", async () => {
      const [here, there] = [await browser(), await browser()];
      const before = (await read()).tokenVersion ?? 0;
      const token = await ask();
      expect(
        await confirmEmailChange({ token, session: { userId, sid: here } }),
      ).toMatchObject({ kind: "confirmed", tokenVersion: before + 1 });
      expect(await signedOut(here)).toBe(false);
      expect(await signedOut(there)).toBe(true);
    });

    it("does not accept a browser that was signed out meanwhile", async () => {
      const sid = await browser();
      await withServiceDb((db) =>
        db
          .update(captainSessions)
          .set({ revokedAt: new Date() })
          .where(eq(captainSessions.id, sid)),
      );
      const token = await ask();
      expect(
        await confirmEmailChange({ token, session: { userId, sid } }),
      ).toEqual({ kind: "password_required" });
      expect((await read()).email).toBe(oldEmail);
    });

    it("counts once when it is pressed twice at the same time", async () => {
      const token = await ask();
      const kinds = (
        await Promise.all([withPassword(token), withPassword(token)])
      ).map((outcome) => outcome.kind);
      expect(kinds.sort()).toEqual(["confirmed", "invalid"]);
      expect((await read()).email).toBe(newEmail);
    });

    it("refuses an address that was taken in the meantime", async () => {
      const token = await ask();
      const other = await account({ email: newEmail });
      expect(await withPassword(token)).toEqual({ kind: "taken" });
      expect((await read()).email).toBe(oldEmail);
      expect((await read(other)).email).toBe(newEmail);
    });

    it("refuses an expired, unknown or foreign link", async () => {
      const token = await ask();
      await withServiceDb((db) =>
        db
          .update(verificationTokens)
          .set({ expires: new Date(Date.now() - 1000) })
          .where(
            eq(
              verificationTokens.identifier,
              `email-change:${userId}:${newEmail}`,
            ),
          ),
      );
      const signUpLink = await createEmailVerificationToken(oldEmail);
      for (const bad of [token, "0".repeat(64), "", signUpLink]) {
        expect(await readEmailChangeLink(bad)).toBeNull();
        expect(await withPassword(bad)).toEqual({ kind: "invalid" });
      }
    });

    it("ends sign-in links on their way to either address", async () => {
      const token = await ask();
      await createEmailVerificationToken(oldEmail);
      await createEmailVerificationToken(newEmail);
      await withPassword(token);
      const left = await withServiceDb((db) =>
        db
          .select()
          .from(verificationTokens)
          .where(inArray(verificationTokens.identifier, [oldEmail, newEmail])),
      );
      expect(left).toEqual([]);
    });
  });

  describe("while it waits", () => {
    it("sends the link again, and both links work", async () => {
      const first = await ask();
      await expect(resendEmailChange(userId)).resolves.toEqual({
        pendingEmail: newEmail,
      });
      const second = letters.sent.at(-1)?.token ?? "";
      expect(second).not.toBe(first);
      expect(await readEmailChangeLink(second)).toMatchObject({
        state: "open",
      });
      expect(await withPassword(first)).toMatchObject({ kind: "confirmed" });
      expect(await withPassword(second)).toEqual({ kind: "invalid" });
    });

    // The address may be a stranger's, and they did not ask for letters.
    it("sends five letters an hour, also when asked many times at once", async () => {
      await ask();
      const answers = await Promise.allSettled(
        Array.from({ length: 12 }, () => resendEmailChange(userId)),
      );
      expect(letters.sent).toHaveLength(5);
      const refused = answers.filter(({ status }) => status === "rejected");
      expect(refused).toHaveLength(8);
      expect(refused[0]).toMatchObject({ reason: { code: "RATE_LIMITED" } });
    });

    it("replaces the address when another one is entered", async () => {
      const typo = await ask(`vitest-typo-${run}@example.com`);
      const right = await ask();
      expect(await withPassword(typo)).toEqual({ kind: "invalid" });
      expect(await pendingEmailChange(userId)).toBe(newEmail);
      expect(await withPassword(right)).toMatchObject({ kind: "confirmed" });
    });

    it("can be cancelled", async () => {
      const token = await ask();
      await cancelEmailChange(userId);
      expect(await withPassword(token)).toEqual({ kind: "invalid" });
      await expect(resendEmailChange(userId)).rejects.toThrow(
        "EMAIL_CHANGE_NOT_FOUND",
      );
    });

    // The way out for somebody whose account was open to a stranger.
    it("ends with a new password", async () => {
      const token = await ask();
      await changeCaptainPassword(userId, PASSWORD, "vitest-other-5678");
      expect(await pendingEmailChange(userId)).toBeNull();
      expect(await withPassword(token, "vitest-other-5678")).toEqual({
        kind: "invalid",
      });
    });

    // Both take the account first and then the link. The other way round
    // Postgres would stop one of the two.
    it("a new password in the same moment wins", async () => {
      const token = await ask();
      const waits = async () => {
        const { rows } = (await withServiceDb((db) =>
          db.execute(
            sql`select count(*)::int as n from pg_locks where not granted`,
          ),
        )) as unknown as { rows: { n: number }[] };
        return (rows[0]?.n ?? 0) > 0;
      };
      let confirming: ReturnType<typeof withPassword> | null = null;
      await withServiceDbTransaction(async (tx) => {
        await tx
          .update(users)
          .set({ tokenVersion: 9 })
          .where(eq(users.id, userId));
        confirming = withPassword(token);
        await vi.waitFor(async () => expect(await waits()).toBe(true));
        await deleteOpenEmailChange(tx, userId);
      });
      expect(await confirming).toEqual({ kind: "invalid" });
      expect(await read()).toMatchObject({ email: oldEmail, tokenVersion: 9 });
    });

    it("touches nobody else's change", async () => {
      const token = await ask();
      const mine = userId;
      userId = await account();
      await ask(`vitest-second-${run}@example.com`);
      await cancelEmailChange(userId);
      expect(await pendingEmailChange(mine)).toBe(newEmail);
      expect(await withPassword(token)).toMatchObject({ userId: mine });
    });
  });

  it("keeps passkeys, Google, Apple and AI apps", async () => {
    const providerAccountId = `vitest-${run}`;
    const raw = `vitest-${randomUUID()}`;
    await withServiceDb(async (db) => {
      await db.insert(accountsAuth).values(
        ["google", "apple"].map((provider) => ({
          userId,
          type: "oauth",
          provider,
          providerAccountId,
        })),
      );
      await db.insert(captainPasskeys).values({
        userId,
        credentialId: `vitest-${run}`,
        publicKey: "vitest",
        name: "Phone",
      });
    });
    const grant = await upsertMcpGrant({
      userId,
      clientId: "grok",
      scopes: ["budget.summary.read"],
      includeArt9: false,
    });
    await insertMcpToken({
      grantId: grant.id,
      tokenHash: hashMcpToken(raw),
      kind: "refresh",
      scopes: ["budget.summary.read"],
      audience: "vitest",
      expiresAt: new Date(Date.now() + 60_000),
    });

    await withPassword(await ask());

    for (const provider of ["google", "apple"] as const) {
      expect(
        await evaluateOauthSignIn({
          provider,
          providerAccountId,
          email: oldEmail,
          profile: { email_verified: true },
        }),
      ).toMatchObject({ reason: "existing_oauth" });
    }
    const passkeys = await withServiceDb((db) =>
      db
        .select({ name: captainPasskeys.name })
        .from(captainPasskeys)
        .where(eq(captainPasskeys.userId, userId)),
    );
    expect(passkeys).toEqual([{ name: "Phone" }]);
    expect(await findMcpTokenByRaw(raw)).toMatchObject({ userId });
  });

  // `verification_tokens` has no link to `users`, so nothing goes by itself.
  describe("deleting the account", () => {
    /** One row of every kind that names the person or an address of theirs. */
    async function leaveTraces() {
      await withPassword(await ask());
      await verifyEmailToken(
        newEmail,
        await createEmailVerificationToken(newEmail),
      );
      await createEmailVerificationToken(newEmail);
      await withServiceDb((db) =>
        db.insert(verificationTokens).values({
          identifier: `code:${newEmail}:${run}`,
          token: run,
          expires: new Date(Date.now() + 60_000),
        }),
      );
      await ask(`vitest-next-${run}@example.com`);
      await withServiceDb((db) =>
        db.insert(verificationTokens).values(
          ["passkey-confirm", "oauth-link"].map((kind) => ({
            identifier: `${kind}:${userId}:${randomUUID()}`,
            token: run,
            expires: new Date(Date.now() + 60_000),
          })),
        ),
      );
    }
    const traces = async () => {
      const rows = await withServiceDb((db) =>
        db.select().from(verificationTokens),
      );
      return rows
        .map(({ identifier }) => identifier)
        .filter((text) => text.includes(userId) || text.includes(run));
    };

    beforeEach(async () => {
      await leaveTraces();
      expect(await traces()).toHaveLength(7);
    });

    it("by the person leaves no address behind", async () => {
      await deleteCaptainAccount({
        userId,
        confirmEmail: newEmail,
        confirmPhrase: "DELETE",
        currentPassword: PASSWORD,
      });
      expect(await traces()).toEqual([]);
    });

    it("by the operator leaves no address behind", async () => {
      await deleteOpsOwnerAccount({
        actorUserId: randomUUID(),
        ownerUserId: userId,
        confirmEmail: newEmail,
        confirmPhrase: "DELETE",
      });
      expect(await traces()).toEqual([]);
    });

    it("leaves everybody else's links alone", async () => {
      const other = `vitest-other-${run}@example.com`;
      await createEmailVerificationToken(other);
      await deleteCaptainAccount({
        userId,
        confirmEmail: newEmail,
        confirmPhrase: "DELETE",
        currentPassword: PASSWORD,
      });
      expect(await traces()).toEqual([other]);
    });
  });

  describe("connecting Apple with a hidden address", () => {
    const connect = () =>
      evaluateOauthSignIn({
        provider: "apple",
        providerAccountId: `vitest-${run}-other`,
        email: "hidden@privaterelay.appleid.com",
      });

    it("works while a change waits", async () => {
      await setOauthLinkIntentCookie({
        userId,
        sid: undefined,
        provider: "apple",
      });
      await ask();
      expect(await connect()).toMatchObject({
        reason: "explicit_link",
        attachUserId: userId,
      });
      // The cookie is still there. The permission is not.
      expect(await connect()).toMatchObject({ kind: "deny" });
    });

    it("cannot be finished once the account has moved", async () => {
      await setOauthLinkIntentCookie({
        userId,
        sid: undefined,
        provider: "apple",
      });
      await withPassword(await ask());
      expect(await connect()).toMatchObject({
        kind: "deny",
        code: "OAUTH_LINK_REQUIRES_INTENT",
        attachUserId: null,
      });
    });
  });
});
