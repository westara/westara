/**
 * The limit on password tries, through the real provider of config.ts and the
 * real counter table. Skips when DATABASE_URL is unset. Synthetic people only.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { getAuthOptions } from "@/lib/auth/config";
import { hashPassword } from "@/lib/auth/password";
import { clearAuthAttempts, entityKey } from "@/lib/auth/throttle";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { auditLog } from "@/lib/db/domain-schema";

const checked = vi.hoisted(() => ({ passwords: 0, turnstile: true }));
vi.mock("@/lib/auth/password", async (original) => {
  const real = await original<typeof import("@/lib/auth/password")>();
  return {
    ...real,
    verifyPasswordSafe: async (password: string, hash?: string | null) => {
      checked.passwords += 1;
      return real.verifyPasswordSafe(password, hash);
    },
  };
});
vi.mock("@/lib/auth/turnstile", async (original) => {
  const real = await original<typeof import("@/lib/auth/turnstile")>();
  return {
    ...real,
    assertTurnstileToken: async () => {
      if (!checked.turnstile) throw new real.TurnstileError("no token");
    },
  };
});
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

type Authorize = (
  credentials: Record<string, string>,
  request: { headers: Record<string, string> },
) => Promise<{ id: string } | null>;

/** One password sign-in from one address: who it lets in, or the error code. */
async function signIn(email: string, password: string, ip = "203.0.113.7") {
  const provider = getAuthOptions().providers.find(
    (candidate) => candidate.options?.id === "credentials",
  );
  const authorize = provider?.options?.authorize as Authorize | undefined;
  if (!authorize) throw new Error("password provider missing");
  try {
    const user = await authorize(
      { email, password },
      { headers: { "x-forwarded-for": ip, "x-real-ip": ip } },
    );
    return user ? "in" : "wrong";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

async function counted(scope: "login" | "login_account", identifier: string) {
  const rows = await withOwnerDb((db) =>
    db
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(eq(auditLog.entityType, entityKey(scope, identifier))),
  );
  return rows.length;
}

describe.skipIf(!hasDb)("password tries", () => {
  const ids: string[] = [];
  const emails: string[] = [];

  async function account(input: { verified?: boolean } = {}) {
    const email = `vitest-${randomUUID()}@example.com`;
    const passwordHash = await hashPassword(PASSWORD);
    const [row] = await withServiceDb((db) =>
      db
        .insert(users)
        .values({
          email,
          passwordHash,
          emailVerified: input.verified === false ? null : new Date(),
        })
        .returning({ id: users.id }),
    );
    if (!row) throw new Error("expected a row");
    ids.push(row.id);
    emails.push(email);
    return email;
  }

  beforeEach(() => {
    Object.assign(checked, { passwords: 0, turnstile: true });
  });
  afterAll(async () => {
    for (const email of emails) {
      await clearAuthAttempts("login_account", email);
      for (let host = 1; host <= 30; host += 1) {
        await clearAuthAttempts("login", `${email}|203.0.113.${host}`);
      }
    }
    if (ids.length > 0) {
      await withServiceDb((db) =>
        db.delete(users).where(inArray(users.id, ids)),
      );
    }
  });

  it("tests no more than five passwords when many arrive at once", async () => {
    const email = await account();
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, n) => signIn(email, `wrong-${n}`)),
    );
    expect(checked.passwords).toBe(5);
    expect(answers.filter((answer) => answer === "RATE_LIMITED")).toHaveLength(
      7,
    );
  });

  it("tests no more than twenty per account from many addresses at once", async () => {
    const email = await account();
    const answers = await Promise.all(
      Array.from({ length: 28 }, (_, n) =>
        signIn(email, `wrong-${n}`, `203.0.113.${n + 1}`),
      ),
    );
    expect(checked.passwords).toBe(20);
    expect(answers.filter((answer) => answer === "RATE_LIMITED")).toHaveLength(
      8,
    );
  });

  // Otherwise one address could lock the owner out everywhere.
  it("keeps refused tries off the account's own counter", async () => {
    const email = await account();
    for (let n = 0; n < 9; n += 1) await signIn(email, "wrong");
    expect(await counted("login_account", email)).toBe(5);
    expect(await signIn(email, PASSWORD, "203.0.113.8")).toBe("in");
  });

  it("starts again at zero after the right password", async () => {
    const email = await account();
    for (let n = 0; n < 4; n += 1) await signIn(email, "wrong");
    expect(await signIn(email, PASSWORD)).toBe("in");
    expect(await counted("login", `${email}|203.0.113.7`)).toBe(0);
    expect(await counted("login_account", email)).toBe(0);
  });

  it("does not lock out the right password of an unconfirmed address", async () => {
    const email = await account({ verified: false });
    for (let n = 0; n < 7; n += 1) {
      expect(await signIn(email, PASSWORD)).toBe("EMAIL_NOT_VERIFIED");
    }
  });

  it("counts nothing when the robot check fails", async () => {
    const email = await account();
    checked.turnstile = false;
    for (let n = 0; n < 7; n += 1) {
      expect(await signIn(email, "wrong")).toBe("TURNSTILE_FAILED");
    }
    expect(await counted("login", `${email}|203.0.113.7`)).toBe(0);
    checked.turnstile = true;
    expect(await signIn(email, PASSWORD)).toBe("in");
  });
});
