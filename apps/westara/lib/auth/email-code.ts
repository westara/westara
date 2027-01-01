import "server-only";

import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";

import { EMAIL_CODE_LENGTH, isEmailCode } from "@/lib/auth/email-code-shared";
import { normalizeAuthEmailParam } from "@/lib/auth/email-verification-shared";
import {
  deleteOutstandingVerificationTokens,
  EMAIL_CODE_IDENTIFIER_PREFIX,
  emailCodeIdentifierPrefix,
} from "@/lib/auth/verification-token-cleanup";
import { withServiceDbTransaction } from "@/lib/db";
import { verificationTokens } from "@/lib/db/auth-schema";
import { authSecret, secureAuthCookiesEnabled } from "@/lib/env";

/**
 * The six-digit code in the sign-in letter.
 *
 * It works only in the browser that asked for the letter: that browser holds a
 * random key in a cookie, and the key is part of what is stored. Someone who
 * reads the code over a shoulder cannot use it on their own device.
 *
 * A right code is not a sign-in by itself. It is swapped for a fresh one-time
 * link token, so the person goes through the same last step as with the link:
 * registration gate, unproven password, invitation, second factor.
 */
export const EMAIL_CODE_BROWSER_COOKIE = "westara.email-code";

export const EMAIL_CODE_TTL_MS = 10 * 60_000;
/** A little longer than the code, so a late try gets a clear answer. */
const BROWSER_COOKIE_MAX_AGE_SEC = 15 * 60;
/** The browser follows the swapped token at once. */
const SWAPPED_LINK_TTL_MS = 2 * 60_000;

/** Keep the key of a browser that asks again, or its open code would die. */
export function emailCodeBrowserKey(cookieValue: string | undefined): string {
  return cookieValue && /^[\w-]{43}$/.test(cookieValue)
    ? cookieValue
    : randomBytes(32).toString("base64url");
}

function browserCookie(value: string, maxAgeSec: number): string {
  return [
    `${EMAIL_CODE_BROWSER_COOKIE}=${value}`,
    "Path=/api/auth",
    `Max-Age=${maxAgeSec}`,
    "HttpOnly",
    "SameSite=Strict",
    secureAuthCookiesEnabled() ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function emailCodeBrowserCookie(browserKey: string): string {
  return browserCookie(browserKey, BROWSER_COOKIE_MAX_AGE_SEC);
}

export function expiredEmailCodeBrowserCookie(): string {
  return browserCookie("", 0);
}

/** One open code per address and browser. */
function codeIdentifier(email: string, browserKey: string): string {
  const browser = createHash("sha256").update(browserKey).digest("base64url");
  return `${emailCodeIdentifierPrefix(email)}${browser}`;
}

/** Keyed: six digits alone would be guessed from a plain hash in no time. */
function codeHash(identifier: string, code: string): string {
  return createHmac("sha256", authSecret())
    .update(`email-code:${identifier}:${code}`)
    .digest("hex");
}

/** How NextAuth stores an emailed link token (`hashToken`, no provider secret). */
export function nextAuthLinkTokenHash(token: string): string {
  return createHash("sha256").update(`${token}${authSecret()}`).digest("hex");
}

/** Replaces this browser's open code. Returns the digits for the letter. */
export async function issueEmailCode(input: {
  email: string;
  browserKey: string;
}): Promise<string> {
  const email = normalizeAuthEmailParam(input.email);
  if (!email) throw new Error("INVALID_EMAIL");
  const identifier = codeIdentifier(email, input.browserKey);
  const code = String(randomInt(10 ** EMAIL_CODE_LENGTH)).padStart(
    EMAIL_CODE_LENGTH,
    "0",
  );
  const now = Date.now();
  await withServiceDbTransaction(async (db) => {
    await db
      .delete(verificationTokens)
      .where(eq(verificationTokens.identifier, identifier));
    // Unused codes carry an address. Do not keep them around.
    await db
      .delete(verificationTokens)
      .where(
        and(
          sql`starts_with(${verificationTokens.identifier}, ${EMAIL_CODE_IDENTIFIER_PREFIX})`,
          lt(verificationTokens.expires, new Date(now)),
        ),
      );
    await db.insert(verificationTokens).values({
      identifier,
      token: codeHash(identifier, code),
      expires: new Date(now + EMAIL_CODE_TTL_MS),
    });
  });
  return code;
}

/**
 * Swaps a right code for a one-time link token, or returns null. The delete is
 * the check, so two requests with the same code cannot both win. Success also
 * cancels every other open link and code of this address.
 */
export async function redeemEmailCode(input: {
  email: string;
  code: string;
  browserKey: string | undefined;
}): Promise<string | null> {
  const email = normalizeAuthEmailParam(input.email);
  const { browserKey, code } = input;
  if (!email || !browserKey || !isEmailCode(code)) return null;
  const identifier = codeIdentifier(email, browserKey);
  return withServiceDbTransaction(async (db) => {
    const [row] = await db
      .delete(verificationTokens)
      .where(
        and(
          eq(verificationTokens.identifier, identifier),
          eq(verificationTokens.token, codeHash(identifier, code)),
        ),
      )
      .returning({ expires: verificationTokens.expires });
    if (!row || row.expires.getTime() <= Date.now()) return null;

    await deleteOutstandingVerificationTokens(db, email);
    const token = randomBytes(32).toString("hex");
    await db.insert(verificationTokens).values({
      identifier: email,
      token: nextAuthLinkTokenHash(token),
      expires: new Date(Date.now() + SWAPPED_LINK_TTL_MS),
    });
    return token;
  });
}
