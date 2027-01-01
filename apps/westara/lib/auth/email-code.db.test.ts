/**
 * The six-digit sign-in code against a real table. Skips when DATABASE_URL is
 * unset. Synthetic addresses only.
 */
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  EMAIL_CODE_TTL_MS,
  emailCodeBrowserKey,
  issueEmailCode,
  nextAuthLinkTokenHash,
  redeemEmailCode,
} from "@/lib/auth/email-code";
import {
  deleteOutstandingEmailCodes,
  deleteOutstandingVerificationTokens,
} from "@/lib/auth/verification-token-cleanup";
import { withServiceDb } from "@/lib/db";
import { verificationTokens } from "@/lib/db/auth-schema";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const RUN = `vitest-code-${randomUUID()}`;
let n = 0;

const newEmail = () => `${RUN}-${++n}@example.com`;
const newBrowser = () => emailCodeBrowserKey(undefined);
const otherCode = (code: string) => (code === "000000" ? "000001" : "000000");

function rows() {
  return withServiceDb((db) =>
    db
      .select()
      .from(verificationTokens)
      .where(sql`strpos(${verificationTokens.identifier}, ${RUN}) > 0`),
  );
}

async function openLink(email: string) {
  await withServiceDb((db) =>
    db.insert(verificationTokens).values({
      identifier: email,
      token: `link-${randomUUID()}`,
      expires: new Date(Date.now() + 60_000),
    }),
  );
}

describe.skipIf(!hasDb)("email sign-in code", () => {
  beforeAll(() => {
    vi.stubEnv("NEXTAUTH_SECRET", "vitest-email-code-secret");
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await withServiceDb((db) =>
      db
        .delete(verificationTokens)
        .where(sql`strpos(${verificationTokens.identifier}, ${RUN}) > 0`),
    );
  });

  it("swaps a right code for a link token NextAuth accepts, once", async () => {
    const email = newEmail();
    const browserKey = newBrowser();
    await openLink(email);
    const code = await issueEmailCode({
      email: ` ${email.toUpperCase()} `,
      browserKey,
    });
    expect(code).toMatch(/^\d{6}$/);

    const token = await redeemEmailCode({ email, code, browserKey });
    expect(token).toBeTruthy();
    // Only the swapped token is left: the letter's link and code are spent.
    const left = (await rows()).filter((row) => row.identifier.includes(email));
    expect(left).toHaveLength(1);
    expect(left[0]?.identifier).toBe(email);
    expect(left[0]?.token).toBe(nextAuthLinkTokenHash(token ?? ""));

    expect(await redeemEmailCode({ email, code, browserKey })).toBeNull();
  });

  it("lets only one of two requests with the same code win", async () => {
    const email = newEmail();
    const browserKey = newBrowser();
    const code = await issueEmailCode({ email, browserKey });
    const answers = await Promise.all([
      redeemEmailCode({ email, code, browserKey }),
      redeemEmailCode({ email, code, browserKey }),
    ]);
    expect(answers.filter(Boolean)).toHaveLength(1);
  });

  it("refuses a wrong code, another browser, no browser and another address", async () => {
    const email = newEmail();
    const browserKey = newBrowser();
    const code = await issueEmailCode({ email, browserKey });
    for (const attempt of [
      { email, code: otherCode(code), browserKey },
      { email, code, browserKey: newBrowser() },
      { email, code, browserKey: undefined },
      { email: newEmail(), code, browserKey },
      { email, code: `${code}0`, browserKey },
    ]) {
      expect(await redeemEmailCode(attempt)).toBeNull();
    }
    // None of that used up the real one.
    expect(await redeemEmailCode({ email, code, browserKey })).toBeTruthy();
  });

  it("refuses an expired code", async () => {
    const email = newEmail();
    const browserKey = newBrowser();
    const code = await issueEmailCode({ email, browserKey });
    vi.useFakeTimers({
      now: Date.now() + EMAIL_CODE_TTL_MS + 1,
      toFake: ["Date"],
    });
    try {
      expect(await redeemEmailCode({ email, code, browserKey })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps only the newest code of a browser, and one per browser", async () => {
    const email = newEmail();
    const browserKey = newBrowser();
    const other = newBrowser();
    const first = await issueEmailCode({ email, browserKey });
    // Someone else asking for this address does not cancel the owner's code.
    await issueEmailCode({ email, browserKey: other });
    let second = await issueEmailCode({ email, browserKey });
    while (second === first)
      second = await issueEmailCode({ email, browserKey });
    expect(
      await redeemEmailCode({ email, code: first, browserKey }),
    ).toBeNull();
    expect(
      await redeemEmailCode({ email, code: second, browserKey }),
    ).toBeTruthy();
  });

  it("never stores the digits or the browser key", async () => {
    const email = newEmail();
    const browserKey = newBrowser();
    const code = await issueEmailCode({ email, browserKey });
    const row = (await rows()).find((r) => r.identifier.includes(email));
    expect(row?.token).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.token).not.toBe(code);
    expect(row?.identifier).not.toContain(browserKey);
  });

  // `_` is a wildcard in LIKE and an ordinary letter in an address.
  it("goes away with a password change, only for that address", async () => {
    const email = `${RUN}_x@example.com`;
    const lookalike = `${RUN}ax@example.com`;
    const browserKey = newBrowser();
    const code = await issueEmailCode({ email, browserKey });
    const kept = await issueEmailCode({ email: lookalike, browserKey });
    await openLink(email);
    await withServiceDb((db) => deleteOutstandingVerificationTokens(db, email));
    expect(await redeemEmailCode({ email, code, browserKey })).toBeNull();
    expect((await rows()).some((row) => row.identifier === email)).toBe(false);
    expect(
      await redeemEmailCode({ email: lookalike, code: kept, browserKey }),
    ).toBeTruthy();
  });

  it("is spent when the link was used, other links stay", async () => {
    const email = newEmail();
    const browserKey = newBrowser();
    await openLink(email);
    const code = await issueEmailCode({ email, browserKey });
    await withServiceDb((db) => deleteOutstandingEmailCodes(db, email));
    expect(await redeemEmailCode({ email, code, browserKey })).toBeNull();
    const links = await withServiceDb((db) =>
      db
        .select()
        .from(verificationTokens)
        .where(eq(verificationTokens.identifier, email)),
    );
    expect(links).toHaveLength(1);
  });
});

describe("link token hash", () => {
  // The swap only works while NextAuth hashes tokens the same way.
  it("matches the installed NextAuth", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "vitest-email-code-secret");
    const require = createRequire(import.meta.url);
    const root = path.dirname(require.resolve("next-auth"));
    const { hashToken } = require(path.join(root, "core/lib/utils.js")) as {
      hashToken: (token: string, options: unknown) => string;
    };
    expect(nextAuthLinkTokenHash("abc")).toBe(
      hashToken("abc", { provider: {}, secret: "vitest-email-code-secret" }),
    );
    vi.unstubAllEnvs();
  });
});
