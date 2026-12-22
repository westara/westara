import "server-only";

import { eq, sql } from "drizzle-orm";

import {
  hashPassword,
  isPasswordStrongEnough,
  verifyPasswordSafe,
} from "@/lib/auth/password";
import { invalidateUserTokenVersionCache } from "@/lib/auth/token-version";
import { deleteOutstandingVerificationTokens } from "@/lib/auth/verification-token-cleanup";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";

async function getUserAuthRow(userId: string) {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        id: users.id,
        email: users.email,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return row ?? null;
  });
}

export async function changeCaptainPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  if (currentPassword === newPassword) {
    throw new Error("PASSWORD_UNCHANGED");
  }

  const user = await getUserAuthRow(userId);
  if (!user) throw new Error("USER_NOT_FOUND");

  if (!isPasswordStrongEnough(newPassword, { email: user.email })) {
    throw new Error("WEAK_PASSWORD");
  }

  if (!user.passwordHash) {
    throw new Error("NO_PASSWORD_SET");
  }

  const valid = await verifyPasswordSafe(currentPassword, user.passwordHash);
  if (!valid) {
    throw new Error("INVALID_CURRENT_PASSWORD");
  }

  const passwordHash = await hashPassword(newPassword);
  await commitPasswordHash(userId, user.email, passwordHash);
}

/**
 * First-time set, or replace when the caller already proved a fresh magic-link
 * session. A password that is already set is left unchanged unless that proof
 * is true — the route must not trust a missing `currentPassword` field alone.
 */
export async function setOrReplaceCaptainPasswordWithoutCurrent(
  userId: string,
  newPassword: string,
  allowReplaceWithoutCurrent: boolean,
): Promise<void> {
  const user = await getUserAuthRow(userId);
  if (!user) throw new Error("USER_NOT_FOUND");

  if (!user.passwordHash) {
    await setCaptainPasswordForUser(userId, newPassword);
    return;
  }

  if (!allowReplaceWithoutCurrent) {
    throw new Error("CURRENT_PASSWORD_REQUIRED");
  }

  if (!isPasswordStrongEnough(newPassword, { email: user.email })) {
    throw new Error("WEAK_PASSWORD");
  }

  const same = await verifyPasswordSafe(newPassword, user.passwordHash);
  if (same) throw new Error("PASSWORD_UNCHANGED");

  const passwordHash = await hashPassword(newPassword);
  await commitPasswordHash(userId, user.email, passwordHash);
}

async function commitPasswordHash(
  userId: string,
  email: string,
  passwordHash: string,
): Promise<void> {
  // One transaction: hash, outstanding magic links, and session revoke.
  // A failure rolls back all three. No post-commit window.
  await withServiceDbTransaction(async (db) => {
    await db
      .update(users)
      .set({
        passwordHash,
        tokenVersion: sql`${users.tokenVersion} + 1`,
      })
      .where(eq(users.id, userId));
    await deleteOutstandingVerificationTokens(db, email);
    const { revokeActiveCaptainSessions } = await import(
      "@/lib/auth/captain-sessions"
    );
    await revokeActiveCaptainSessions(db, userId);
  });
  invalidateUserTokenVersionCache(userId);
}

export async function setCaptainPasswordForUser(
  userId: string,
  newPassword: string,
): Promise<void> {
  const user = await getUserAuthRow(userId);
  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.passwordHash) throw new Error("PASSWORD_ALREADY_SET");

  if (!isPasswordStrongEnough(newPassword, { email: user.email })) {
    throw new Error("WEAK_PASSWORD");
  }

  const passwordHash = await hashPassword(newPassword);
  await commitPasswordHash(userId, user.email, passwordHash);
}

export async function changeCaptainEmail(
  userId: string,
  currentPassword: string,
  newEmail: string,
): Promise<{ email: string }> {
  const normalized = newEmail.trim().toLowerCase();
  if (!normalized?.includes("@")) {
    throw new Error("INVALID_EMAIL");
  }

  const user = await getUserAuthRow(userId);
  if (!user) throw new Error("USER_NOT_FOUND");

  if (!user.passwordHash) {
    throw new Error("NO_PASSWORD_SET");
  }

  const valid = await verifyPasswordSafe(currentPassword, user.passwordHash);
  if (!valid) {
    throw new Error("INVALID_CURRENT_PASSWORD");
  }

  if (normalized === user.email.toLowerCase()) {
    throw new Error("EMAIL_UNCHANGED");
  }

  const { resetNotesConsentOnEmailChange } = await import(
    "@/lib/captain/comms/email-notes-consent"
  );
  const result = await withServiceDbTransaction(async (db) => {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);

    if (existing && existing.id !== userId) {
      throw new Error("EMAIL_EXISTS");
    }

    // Reset verification + revoke sessions in one write (no post-update window).
    const [updated] = await db
      .update(users)
      .set({
        email: normalized,
        emailVerified: null,
        emailVerifiedByLink: null,
        tokenVersion: sql`${users.tokenVersion} + 1`,
      })
      .where(eq(users.id, userId))
      .returning({ email: users.email });

    if (!updated) throw new Error("UPDATE_FAILED");
    const { revokeActiveCaptainSessions } = await import(
      "@/lib/auth/captain-sessions"
    );
    await revokeActiveCaptainSessions(db, userId);
    await resetNotesConsentOnEmailChange(userId, db);
    return { email: updated.email };
  });
  invalidateUserTokenVersionCache(userId);
  return result;
}
