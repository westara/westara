import "server-only";

import { eq, or, sql } from "drizzle-orm";

import { consumedEmailVerificationIdentifier } from "@/lib/auth/email-verification-shared";
import { users, verificationTokens } from "@/lib/db/auth-schema";
import type { CaptainDb } from "@/lib/db/connection";

/** Sign-in codes: `code:<address>:<browser>`. See `email-code.ts`. */
export const EMAIL_CODE_IDENTIFIER_PREFIX = "code:";

export function emailCodeIdentifierPrefix(email: string): string {
  return `${EMAIL_CODE_IDENTIFIER_PREFIX}${email}:`;
}

/** An email change that waits for its link. See `email-change.ts`. */
export const EMAIL_CHANGE_IDENTIFIER_PREFIX = "email-change:";
/** The same row once its link was used. */
export const EMAIL_CHANGED_IDENTIFIER_PREFIX = "email-changed:";

/** "Confirm with passkey" worked. See `passkey-challenge.ts`. */
export const PASSKEY_CONFIRM_IDENTIFIER_PREFIX = "passkey-confirm:";
/** Google or Apple is being connected. See `oauth-link-once.ts`. */
export const OAUTH_LINK_IDENTIFIER_PREFIX = "oauth-link:";

/** Not LIKE: `_` and `%` are allowed in an address. */
export function tokensStartingWith(prefix: string) {
  return sql`starts_with(${verificationTokens.identifier}, ${prefix})`;
}

function emailCodesOf(email: string) {
  return tokensStartingWith(emailCodeIdentifierPrefix(email));
}

/**
 * Drops outstanding magic-link, sign-in-code and email-verification rows for
 * this address. Consumed markers use `verified:${email}` and are left in place.
 */
export async function deleteOutstandingVerificationTokens(
  db: CaptainDb,
  email: string,
): Promise<void> {
  const identifier = email.trim().toLowerCase();
  if (!identifier) return;
  await db
    .delete(verificationTokens)
    .where(
      or(
        eq(verificationTokens.identifier, identifier),
        emailCodesOf(identifier),
      ),
    );
}

/** The link was used: the code from the same letter is spent as well. */
export async function deleteOutstandingEmailCodes(
  db: CaptainDb,
  email: string,
): Promise<void> {
  const identifier = email.trim().toLowerCase();
  if (!identifier) return;
  await db.delete(verificationTokens).where(emailCodesOf(identifier));
}

/** "Cancel", or a new password: whoever asked for the change is out. */
export async function deleteOpenEmailChange(
  db: CaptainDb,
  userId: string,
): Promise<void> {
  await db
    .delete(verificationTokens)
    .where(tokensStartingWith(`${EMAIL_CHANGE_IDENTIFIER_PREFIX}${userId}:`));
}

/**
 * Right before the account row goes: every link, code and marker that names
 * the person or their address. The table has no link to `users`.
 */
export async function deleteAccountVerificationTokens(
  db: CaptainDb,
  userId: string,
): Promise<void> {
  await deleteOpenEmailChange(db, userId);
  for (const prefix of [
    EMAIL_CHANGED_IDENTIFIER_PREFIX,
    PASSKEY_CONFIRM_IDENTIFIER_PREFIX,
    OAUTH_LINK_IDENTIFIER_PREFIX,
  ]) {
    await db
      .delete(verificationTokens)
      .where(tokensStartingWith(`${prefix}${userId}:`));
  }
  const [user] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) return;
  await deleteOutstandingVerificationTokens(db, user.email);
  await db
    .delete(verificationTokens)
    .where(
      eq(
        verificationTokens.identifier,
        consumedEmailVerificationIdentifier(user.email),
      ),
    );
}
