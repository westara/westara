import "server-only";

import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import type { EmailLinkRequest } from "@/lib/auth/email-link-handoff-shared";
import { invalidateUserTokenVersionCache } from "@/lib/auth/token-version";
import { withServiceDbTransaction } from "@/lib/db";
import { accountsAuth, users } from "@/lib/db/auth-schema";
import type { CaptainDb } from "@/lib/db/connection";
import { mcpOauthGrants } from "@/lib/db/mcp-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";
import { isSaaS } from "@/lib/deployment/mode";
import { isHouseholdInviteJoinCallback } from "@/lib/household/household-invite-auth-shared";
import { logger } from "@/lib/logger";

/** An account with a password whose address nobody has confirmed. */
export function unprovenWithPassword(normalizedEmail: string) {
  return and(
    eq(users.email, normalizedEmail),
    isNull(users.emailVerified),
    isNotNull(users.passwordHash),
  );
}

/**
 * End everything that opens an account from before its address was confirmed:
 * Google and Apple logins, passkeys and connected AI apps. Call it before the
 * address is marked confirmed. The password is decided separately.
 *
 * An email change already ends them. This catches accounts that changed their
 * address before it did, and anything added in the same moment.
 */
export async function endUnprovenAccess(
  db: CaptainDb,
  normalizedEmail: string,
): Promise<void> {
  const unproven = db
    .select({ id: users.id })
    .from(users)
    .where(unprovenWithPassword(normalizedEmail));
  await db.delete(accountsAuth).where(inArray(accountsAuth.userId, unproven));
  await db
    .delete(captainPasskeys)
    .where(inArray(captainPasskeys.userId, unproven));
  await db
    .delete(mcpOauthGrants)
    .where(inArray(mcpOauthGrants.userId, unproven));
}

/** Remove the password and end the sessions it opened. Returns the account. */
export async function removeUnprovenPassword(
  db: CaptainDb,
  normalizedEmail: string,
): Promise<string | null> {
  const [row] = await db
    .update(users)
    .set({
      passwordHash: null,
      tokenVersion: sql`${users.tokenVersion} + 1`,
    })
    .where(unprovenWithPassword(normalizedEmail))
    .returning({ id: users.id });
  return row?.id ?? null;
}

/**
 * Drop a password that was set before anyone proved the mailbox.
 *
 * Anyone can register someone else's address with a password of their own. If
 * the real owner later signs in by link, NextAuth marks the address verified,
 * and that foreign password would start to work. The link is the first proof of
 * ownership, so everything set before it goes. The owner can set a new one.
 *
 * The confirmation email is the other way in: see `verifyEmailToken`.
 *
 * SaaS only: self-hosted accounts may sign in without a verified address.
 */
export async function dropUnprovenPassword(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !isSaaS()) return false;
  const userId = await withServiceDbTransaction(async (db) => {
    await endUnprovenAccess(db, normalized);
    return removeUnprovenPassword(db, normalized);
  });
  if (!userId) return false;
  invalidateUserTokenVersionCache(userId);
  logger.info("auth.magic_link.unproven_password_dropped", { userId });
  return true;
}

/** Invitation code from the link. A household invite is not a referral. */
export function invitationCodeFromEmailLink(
  link: EmailLinkRequest | undefined,
): string | null {
  if (!link || isHouseholdInviteJoinCallback(link.callbackPath)) return null;
  return link.signup?.invitationCode ?? null;
}
