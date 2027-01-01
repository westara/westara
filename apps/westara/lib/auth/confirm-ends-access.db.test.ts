/**
 * What somebody set up on an account must not outlive the moment the owner of
 * its address turns up: a stranger signed up with it, or moved an account to it
 * before new addresses had to be confirmed first. Skips when DATABASE_URL is
 * unset. Synthetic people only.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { verifyCaptainCredentials } from "@/lib/auth/credentials";
import { dropUnprovenPassword } from "@/lib/auth/email-link-account";
import {
  createEmailVerificationToken,
  verifyEmailToken,
} from "@/lib/auth/email-verification";
import { hashPassword } from "@/lib/auth/password";
import { withServiceDb } from "@/lib/db";
import { accountsAuth, users, verificationTokens } from "@/lib/db/auth-schema";
import { mcpOauthGrants } from "@/lib/db/mcp-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";

vi.mock("@/lib/deployment/mode", async (original) => ({
  ...(await original<typeof import("@/lib/deployment/mode")>()),
  isSaaS: () => true,
  getDeploymentMode: () => "saas",
}));
vi.mock("@/lib/analytics/auth-funnel-outcomes", () => ({
  recordAuthFunnelOutcomeFireAndForget: () => undefined,
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const PASSWORD = "vitest-pass-1234";

describe.skipIf(!hasDb)("access from before an address was confirmed", () => {
  const ids: string[] = [];
  const markers: string[] = [];
  let userId = "";
  let email = "";

  /** An account with every way in, and an AI app. */
  async function account(verified: boolean) {
    const run = randomUUID();
    email = `vitest-${run}@example.com`;
    markers.push(email, `verified:${email}`);
    const passwordHash = await hashPassword(PASSWORD);
    userId = await withServiceDb(async (db) => {
      const [row] = await db
        .insert(users)
        .values({
          email,
          emailVerified: verified ? new Date() : null,
          passwordHash,
        })
        .returning({ id: users.id });
      if (!row) throw new Error("expected a row");
      ids.push(row.id);
      await db.insert(accountsAuth).values(
        ["google", "apple"].map((provider) => ({
          userId: row.id,
          type: "oauth",
          provider,
          providerAccountId: `vitest-${run}`,
        })),
      );
      await db.insert(captainPasskeys).values({
        userId: row.id,
        credentialId: `vitest-${run}`,
        publicKey: "vitest",
        name: "Phone",
      });
      await db.insert(mcpOauthGrants).values({
        userId: row.id,
        clientId: "grok",
        scopes: "budget.summary.read",
      });
      return row.id;
    });
  }

  /** How many ways in, besides the password, are left. */
  const left = () =>
    withServiceDb(async (db) => {
      const logins = await db
        .select()
        .from(accountsAuth)
        .where(eq(accountsAuth.userId, userId));
      const passkeys = await db
        .select()
        .from(captainPasskeys)
        .where(eq(captainPasskeys.userId, userId));
      const apps = await db
        .select()
        .from(mcpOauthGrants)
        .where(eq(mcpOauthGrants.userId, userId));
      return [logins.length, passkeys.length, apps.length];
    });
  const opens = async (password = PASSWORD) =>
    (await verifyCaptainCredentials(email, password)) != null;
  const isVerified = async () => {
    const [row] = await withServiceDb((db) =>
      db
        .select({ at: users.emailVerified })
        .from(users)
        .where(eq(users.id, userId)),
    );
    return row?.at != null;
  };

  beforeEach(() => account(false));
  afterAll(async () => {
    if (ids.length === 0) return;
    await withServiceDb(async (db) => {
      await db.delete(users).where(inArray(users.id, ids));
      await db
        .delete(verificationTokens)
        .where(inArray(verificationTokens.identifier, markers));
    });
  });

  it("asks for the password and keeps the link for the next try", async () => {
    const token = await createEmailVerificationToken(email);
    expect(await verifyEmailToken(email, token)).toBe("password_required");
    expect(await verifyEmailToken(email, token, { password: "a guess" })).toBe(
      "wrong_password",
    );
    expect(await isVerified()).toBe(false);
    expect(await left()).toEqual([2, 1, 1]);
    expect(await verifyEmailToken(email, token, { password: PASSWORD })).toBe(
      "confirmed",
    );
    expect(await isVerified()).toBe(true);
  });

  it("the right password stays, everything else ends", async () => {
    const token = await createEmailVerificationToken(email);
    await verifyEmailToken(email, token, { password: PASSWORD });
    expect(await opens()).toBe(true);
    expect(await left()).toEqual([0, 0, 0]);
  });

  it("without the password, that ends as well", async () => {
    const token = await createEmailVerificationToken(email);
    expect(
      await verifyEmailToken(email, token, { withoutPassword: true }),
    ).toBe("confirmed");
    expect(await isVerified()).toBe(true);
    expect(await opens()).toBe(false);
    expect(await left()).toEqual([0, 0, 0]);
  });

  it("signs out whoever was in when the password is removed", async () => {
    const version = async () => {
      const [row] = await withServiceDb((db) =>
        db
          .select({ version: users.tokenVersion })
          .from(users)
          .where(eq(users.id, userId)),
      );
      return row?.version ?? 0;
    };
    const before = await version();
    const token = await createEmailVerificationToken(email);
    await verifyEmailToken(email, token, { withoutPassword: true });
    expect(await version()).toBe(before + 1);
  });

  it("a sign-in by email ends all of it", async () => {
    expect(await dropUnprovenPassword(email)).toBe(true);
    expect(await opens()).toBe(false);
    expect(await left()).toEqual([0, 0, 0]);
  });

  it("opening a used link again changes nothing more", async () => {
    const token = await createEmailVerificationToken(email);
    await verifyEmailToken(email, token, { password: PASSWORD });
    expect(
      await verifyEmailToken(email, token, { withoutPassword: true }),
    ).toBe("confirmed");
    expect(await opens()).toBe(true);
  });

  it("keeps everything of an address that was confirmed already", async () => {
    await account(true);
    const token = await createEmailVerificationToken(email);
    expect(await verifyEmailToken(email, token)).toBe("confirmed");
    expect(await dropUnprovenPassword(email)).toBe(false);
    expect(await opens()).toBe(true);
    expect(await left()).toEqual([2, 1, 1]);
  });

  it("the button for no password cannot remove a confirmed one", async () => {
    await account(true);
    const token = await createEmailVerificationToken(email);
    await verifyEmailToken(email, token, { withoutPassword: true });
    expect(await opens()).toBe(true);
    expect(await left()).toEqual([2, 1, 1]);
  });
});
