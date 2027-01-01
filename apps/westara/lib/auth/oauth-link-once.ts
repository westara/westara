import "server-only";

import { createHash } from "node:crypto";
import { and, eq, isNull, lt } from "drizzle-orm";

import { isSessionSid } from "@/lib/auth/captain-session-shared";
import { OAUTH_LINK_INTENT_MAX_AGE_SEC } from "@/lib/auth/oauth-link-intent-shared";
import {
  OAUTH_LINK_IDENTIFIER_PREFIX,
  tokensStartingWith,
} from "@/lib/auth/verification-token-cleanup";
import { withServiceDbTransaction } from "@/lib/db";
import { verificationTokens } from "@/lib/db/auth-schema";
import { captainSessions } from "@/lib/db/captain-sessions-schema";

/**
 * The link-intent cookie proves who started. This row makes it good for one
 * link, and ends it with the session that asked. A session without a device
 * row (from before there were any) has nothing to end.
 */
const linkOf = (userId: string) => `${OAUTH_LINK_IDENTIFIER_PREFIX}${userId}:`;

const storedHash = (intent: string) =>
  createHash("sha256").update(`oauth-link:${intent}`).digest("hex");

export async function storeOauthLinkIntent(input: {
  userId: string;
  sid: string | undefined;
  intent: string;
}): Promise<void> {
  const now = Date.now();
  const identifier = `${linkOf(input.userId)}${input.sid ?? ""}`;
  await withServiceDbTransaction(async (db) => {
    await db
      .delete(verificationTokens)
      .where(
        and(
          tokensStartingWith(OAUTH_LINK_IDENTIFIER_PREFIX),
          lt(verificationTokens.expires, new Date(now)),
        ),
      );
    // The last press counts.
    await db
      .delete(verificationTokens)
      .where(eq(verificationTokens.identifier, identifier));
    await db.insert(verificationTokens).values({
      identifier,
      token: storedHash(input.intent),
      expires: new Date(now + OAUTH_LINK_INTENT_MAX_AGE_SEC * 1000),
    });
  });
}

/** True once per intent, while the session that asked is still signed in. */
export async function spendOauthLinkIntent(input: {
  userId: string;
  intent: string;
}): Promise<boolean> {
  const { userId } = input;
  return withServiceDbTransaction(async (db) => {
    const [row] = await db
      .delete(verificationTokens)
      .where(
        and(
          tokensStartingWith(linkOf(userId)),
          eq(verificationTokens.token, storedHash(input.intent)),
        ),
      )
      .returning({
        identifier: verificationTokens.identifier,
        expires: verificationTokens.expires,
      });
    if (!row || row.expires.getTime() <= Date.now()) return false;
    const sid = row.identifier.slice(linkOf(userId).length);
    if (!sid) return true;
    if (!isSessionSid(sid)) return false;
    const [session] = await db
      .select({ id: captainSessions.id })
      .from(captainSessions)
      .where(
        and(
          eq(captainSessions.id, sid),
          eq(captainSessions.userId, userId),
          isNull(captainSessions.revokedAt),
        ),
      )
      .limit(1);
    return session != null;
  });
}
