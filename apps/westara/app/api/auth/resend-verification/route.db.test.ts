/**
 * The limit on confirmation letters, through the real route and the real
 * counter table. No email leaves. Skips when DATABASE_URL is unset. Synthetic
 * people only.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/resend-verification/route";
import { clearAuthAttempts, entityKey } from "@/lib/auth/throttle";
import { deleteOutstandingVerificationTokens } from "@/lib/auth/verification-token-cleanup";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { auditLog } from "@/lib/db/domain-schema";

const letters = vi.hoisted(() => ({ links: 0, notices: 0 }));
vi.mock("@/lib/auth/email-verification", async (original) => ({
  ...(await original<typeof import("@/lib/auth/email-verification")>()),
  sendEmailVerification: async () => {
    letters.links += 1;
  },
}));
vi.mock("@/lib/auth/existing-account-signup-email", () => ({
  sendExistingAccountSignupNotice: async () => {
    letters.notices += 1;
  },
}));
vi.mock("@/lib/deployment/mode", async (original) => ({
  ...(await original<typeof import("@/lib/deployment/mode")>()),
  isSaaS: () => true,
  getDeploymentMode: () => "saas",
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

async function askFrom(ip: string, email: string) {
  const res = await POST(
    new Request("https://app.example.com/api/auth/resend-verification", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip,
        "x-real-ip": ip,
      },
      body: JSON.stringify({ email }),
    }),
  );
  return res.status;
}

const host = (n: number) => `203.0.113.${n + 1}`;

describe.skipIf(!hasDb)("confirmation letters", () => {
  const ids: string[] = [];
  const emails: string[] = [];

  async function account(verified: boolean) {
    const email = `vitest-${randomUUID()}@example.com`;
    const [row] = await withServiceDb((db) =>
      db
        .insert(users)
        .values({ email, emailVerified: verified ? new Date() : null })
        .returning({ id: users.id }),
    );
    if (!row) throw new Error("expected a row");
    ids.push(row.id);
    emails.push(email);
    return email;
  }

  beforeEach(() => {
    Object.assign(letters, { links: 0, notices: 0 });
  });
  afterAll(async () => {
    for (const email of emails) {
      await clearAuthAttempts("verification_email_send", email);
      for (let n = 0; n < 12; n += 1) {
        await clearAuthAttempts("verify_email", `${email}|${host(n)}`);
      }
      await withServiceDb((db) =>
        deleteOutstandingVerificationTokens(db, email),
      );
    }
    if (ids.length > 0) {
      await withServiceDb((db) =>
        db.delete(users).where(inArray(users.id, ids)),
      );
    }
  });

  it("sends no more than five when many are asked for at once", async () => {
    const email = await account(false);
    const answers = await Promise.all(
      Array.from({ length: 12 }, () => askFrom(host(0), email)),
    );
    expect(letters.links).toBe(5);
    expect(answers.filter((status) => status === 429)).toHaveLength(7);
  });

  it("sends no more than five to one address from many places", async () => {
    const email = await account(false);
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, n) => askFrom(host(n), email)),
    );
    expect(letters.links).toBe(5);
    expect(answers.filter((status) => status === 429)).toHaveLength(7);
  });

  it("holds for the notice to a confirmed account too", async () => {
    const email = await account(true);
    await Promise.all(
      Array.from({ length: 12 }, (_, n) => askFrom(host(n), email)),
    );
    expect(letters).toEqual({ links: 0, notices: 5 });
  });

  // Otherwise one place could use up the letters of the address for longer.
  it("keeps refused requests off the address's own counter", async () => {
    const email = await account(false);
    await withOwnerDb((db) =>
      db.insert(auditLog).values(
        Array.from({ length: 5 }, () => ({
          userId: null,
          action: "auth_attempt",
          entityType: entityKey("verify_email", `${email}|${host(0)}`),
          metadata: { scope: "verify_email" },
        })),
      ),
    );
    expect(await askFrom(host(0), email)).toBe(429);
    const counted = await withOwnerDb((db) =>
      db
        .select({ id: auditLog.id })
        .from(auditLog)
        .where(
          eq(auditLog.entityType, entityKey("verification_email_send", email)),
        ),
    );
    expect(counted).toHaveLength(0);
    expect(await askFrom(host(1), email)).toBe(200);
    expect(letters.links).toBe(1);
  });

  it("answers an unknown address like a known one", async () => {
    const email = `vitest-${randomUUID()}@example.com`;
    emails.push(email);
    expect(await askFrom(host(0), email)).toBe(200);
    expect(letters).toEqual({ links: 0, notices: 0 });
  });
});
