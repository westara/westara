import "server-only";

import { createHash, createHmac, randomBytes } from "node:crypto";
import { and, eq, gt, lt, or, sql } from "drizzle-orm";

import { isSessionSid } from "@/lib/auth/captain-session-shared";
import {
  PASSKEY_CHALLENGE_TTL_MS,
  PASSKEY_CONFIRM_TTL_MS,
  PASSKEY_PROVIDER_ID,
} from "@/lib/auth/passkey-shared";
import {
  PASSKEY_CONFIRM_IDENTIFIER_PREFIX as CONFIRM_PREFIX,
  tokensStartingWith,
} from "@/lib/auth/verification-token-cleanup";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { verificationTokens } from "@/lib/db/auth-schema";
import { captainSessions } from "@/lib/db/captain-sessions-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";
import { authSecret, secureAuthCookiesEnabled } from "@/lib/env";

/**
 * Challenges and one-time tokens for passkeys. They live in
 * `verification_tokens` next to the emailed codes, as keyed hashes, and are
 * spent by deleting the row, so two requests cannot both win.
 *
 * A challenge works only in the browser that asked for it: that browser holds
 * a random key in a cookie, and the key is part of the stored identifier.
 */
export const PASSKEY_BROWSER_COOKIE = "westara.passkey";
/** Holds the grant after "Confirm with passkey". Scripts cannot read it. */
export const PASSKEY_CONFIRM_COOKIE = "westara.passkey-confirm";

const CHALLENGE_PREFIX = "passkey-challenge:";
const SIGN_IN_PREFIX = "passkey-sign-in:";
/** The browser follows the swapped token at once. */
const SIGN_IN_TOKEN_TTL_MS = 60_000;

export type PasskeyChallengePurpose =
  | { kind: "sign-in" }
  | { kind: "register"; userId: string }
  | ({ kind: "confirm" } & PasskeyConfirmer);

/** Who confirms, and in which session. */
export type PasskeyConfirmer = { userId: string; sid: string };

/** Keep the key of a browser that asks again, or its open tab would fail. */
export function passkeyBrowserKey(cookieValue: string | undefined): string {
  return cookieValue && /^[\w-]{43}$/.test(cookieValue)
    ? cookieValue
    : randomBytes(32).toString("base64url");
}

function strictCookie(
  name: string,
  value: string,
  path: string,
  maxAgeMs: number,
): string {
  return [
    `${name}=${value}`,
    `Path=${path}`,
    `Max-Age=${maxAgeMs / 1000}`,
    "HttpOnly",
    "SameSite=Strict",
    secureAuthCookiesEnabled() ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

/** `/api`: the sign-in and the settings routes both need it. */
export function passkeyBrowserCookie(browserKey: string): string {
  return strictCookie(
    PASSKEY_BROWSER_COOKIE,
    browserKey,
    "/api",
    PASSKEY_CHALLENGE_TTL_MS,
  );
}

/** Only the settings routes take a confirmation. */
export function passkeyConfirmCookie(grant: string): string {
  return strictCookie(
    PASSKEY_CONFIRM_COOKIE,
    grant,
    "/api/settings",
    PASSKEY_CONFIRM_TTL_MS,
  );
}

function purposeKey(purpose: PasskeyChallengePurpose): string {
  switch (purpose.kind) {
    case "sign-in":
      return "sign-in";
    case "register":
      return `register:${purpose.userId}`;
    case "confirm":
      return `confirm:${purpose.userId}:${purpose.sid}`;
  }
}

function challengeIdentifier(
  purpose: PasskeyChallengePurpose,
  browserKey: string,
): string {
  const browser = createHash("sha256").update(browserKey).digest("base64url");
  return `${CHALLENGE_PREFIX}${purposeKey(purpose)}:${browser}`;
}

/**
 * Labelled, so a passkey token can never be read as an emailed link token,
 * which sits in the same table.
 */
function storedHash(value: string): string {
  return createHmac("sha256", authSecret())
    .update(`${PASSKEY_PROVIDER_ID}:${value}`)
    .digest("hex");
}

export async function storePasskeyChallenge(input: {
  challenge: string;
  purpose: PasskeyChallengePurpose;
  browserKey: string;
}): Promise<void> {
  const now = Date.now();
  await withServiceDbTransaction(async (db) => {
    await db
      .delete(verificationTokens)
      .where(
        and(
          or(
            tokensStartingWith(CHALLENGE_PREFIX),
            tokensStartingWith(SIGN_IN_PREFIX),
            tokensStartingWith(CONFIRM_PREFIX),
          ),
          lt(verificationTokens.expires, new Date(now)),
        ),
      );
    await db.insert(verificationTokens).values({
      identifier: challengeIdentifier(input.purpose, input.browserKey),
      token: storedHash(input.challenge),
      expires: new Date(now + PASSKEY_CHALLENGE_TTL_MS),
    });
  });
}

/** True once per challenge, and only in the browser that asked for it. */
export async function consumePasskeyChallenge(input: {
  challenge: string;
  purpose: PasskeyChallengePurpose;
  browserKey: string | undefined;
}): Promise<boolean> {
  const { browserKey } = input;
  if (!browserKey) return false;
  const [row] = await withServiceDb((db) =>
    db
      .delete(verificationTokens)
      .where(
        and(
          eq(
            verificationTokens.identifier,
            challengeIdentifier(input.purpose, browserKey),
          ),
          eq(verificationTokens.token, storedHash(input.challenge)),
        ),
      )
      .returning({ expires: verificationTokens.expires }),
  );
  return row != null && row.expires.getTime() > Date.now();
}

/** A verified passkey, swapped for a token NextAuth can sign in with. */
export async function issuePasskeySignInToken(
  passkeyId: string,
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await withServiceDb((db) =>
    db.insert(verificationTokens).values({
      identifier: `${SIGN_IN_PREFIX}${passkeyId}`,
      token: storedHash(token),
      expires: new Date(Date.now() + SIGN_IN_TOKEN_TTL_MS),
    }),
  );
  return token;
}

/** The passkey this token stands for, once. */
export async function consumePasskeySignInToken(
  token: string,
): Promise<string | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [row] = await withServiceDb((db) =>
    db
      .delete(verificationTokens)
      .where(
        and(
          tokensStartingWith(SIGN_IN_PREFIX),
          eq(verificationTokens.token, storedHash(token)),
        ),
      )
      .returning({
        identifier: verificationTokens.identifier,
        expires: verificationTokens.expires,
      }),
  );
  if (!row || row.expires.getTime() <= Date.now()) return null;
  return row.identifier.slice(SIGN_IN_PREFIX.length);
}

/**
 * "Confirm with passkey" worked: good for one change, in this session only.
 * A new one replaces the last. The passkey is marked as used in the same
 * transaction: whoever removes it right now either comes first, and there is no
 * grant, or waits and takes the grant along.
 */
export async function issuePasskeyConfirmGrant(
  who: PasskeyConfirmer,
  passkey: { id: string; counter: number },
): Promise<string | null> {
  const token = randomBytes(32).toString("base64url");
  const identifier = `${CONFIRM_PREFIX}${who.userId}:${who.sid}`;
  return withServiceDbTransaction(async (db) => {
    const used = await db
      .update(captainPasskeys)
      .set({ counter: passkey.counter, lastUsedAt: new Date() })
      .where(eq(captainPasskeys.id, passkey.id))
      .returning({ id: captainPasskeys.id });
    if (used.length === 0) return null;
    await db
      .delete(verificationTokens)
      .where(eq(verificationTokens.identifier, identifier));
    await db.insert(verificationTokens).values({
      identifier,
      token: storedHash(token),
      expires: new Date(Date.now() + PASSKEY_CONFIRM_TTL_MS),
    });
    return token;
  });
}

/** Null where nothing can match, so no caller has to check the shapes. */
function liveConfirmGrant(
  who: { userId: string; sid: string | undefined },
  token: string | undefined,
) {
  const { userId, sid } = who;
  if (!sid || !isSessionSid(sid)) return null;
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  return and(
    eq(verificationTokens.identifier, `${CONFIRM_PREFIX}${userId}:${sid}`),
    eq(verificationTokens.token, storedHash(token)),
    gt(verificationTokens.expires, new Date()),
    // Signed out from another device a moment ago: the grant ends with it.
    sql`exists (
      select 1 from ${captainSessions}
      where ${captainSessions.id} = ${sid}::uuid
        and ${captainSessions.userId} = ${userId}::uuid
        and ${captainSessions.revokedAt} is null
    )`,
  );
}

/** Looks without spending, so a typo in the form does not cost the grant. */
export async function holdsPasskeyConfirmGrant(
  who: { userId: string; sid: string | undefined },
  token: string | undefined,
): Promise<boolean> {
  const live = liveConfirmGrant(who, token);
  if (!live) return false;
  const rows = await withServiceDb((db) =>
    db
      .select({ expires: verificationTokens.expires })
      .from(verificationTokens)
      .where(live)
      .limit(1),
  );
  return rows.length > 0;
}

/** True once per grant. */
export async function spendPasskeyConfirmGrant(
  who: { userId: string; sid: string | undefined },
  token: string | undefined,
): Promise<boolean> {
  const live = liveConfirmGrant(who, token);
  if (!live) return false;
  const rows = await withServiceDb((db) =>
    db
      .delete(verificationTokens)
      .where(live)
      .returning({ expires: verificationTokens.expires }),
  );
  return rows.length > 0;
}

/** Of every session of this person. */
export async function deletePasskeyConfirmGrants(
  userId: string,
): Promise<void> {
  await withServiceDb((db) =>
    db
      .delete(verificationTokens)
      .where(tokensStartingWith(`${CONFIRM_PREFIX}${userId}:`)),
  );
}
