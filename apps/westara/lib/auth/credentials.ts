import { eq, sql } from "drizzle-orm";

import { bootstrapNewCaptainAccount } from "@/lib/auth/bootstrap-new-captain-account";
import { assertPasswordNotBreached } from "@/lib/auth/breached-password";
import {
  hashPassword,
  isPasswordStrongEnough,
  verifyPasswordSafe,
} from "@/lib/auth/password";
import { invalidateUserTokenVersionCache } from "@/lib/auth/token-version";
import {
  deleteOpenEmailChange,
  deleteOutstandingVerificationTokens,
} from "@/lib/auth/verification-token-cleanup";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { hasLivePendingHouseholdInviteForEmail } from "@/lib/household/invites";
import type { CaptainLocale } from "@/lib/i18n/config";

export type CaptainAuthUser = {
  id: string;
  email: string;
  name: string | null;
  emailVerified: Date | null;
};

export async function verifyCaptainCredentials(
  email: string,
  password: string,
): Promise<CaptainAuthUser | null> {
  const normalized = email.trim().toLowerCase();

  const user = await withServiceDb(async (db) => {
    const [row] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        passwordHash: users.passwordHash,
        emailVerified: users.emailVerified,
      })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);

    return row ?? null;
  });

  // Always run a bcrypt comparison (against a dummy hash when the user or
  // password is missing) so timing does not reveal whether the email exists.
  const valid = await verifyPasswordSafe(password, user?.passwordHash);
  if (!user || !valid) return null;

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerified,
  };
}

export async function registerCaptainAccount(input: {
  email: string;
  password: string;
  displayName?: string;
  allowEmailLocal?: boolean;
  /** When false, emailVerified stays null until the user confirms via link. */
  markEmailVerified?: boolean;
  /** UI locale from pre-auth cookie — carried into onboarding. */
  locale?: CaptainLocale;
  /** Optional soft intent from sign-up focus chips. */
  captainFocus?: CaptainFocus;
  /** Optional household invite token when registering from an invite link. */
  householdInviteToken?: string;
}): Promise<CaptainAuthUser> {
  const normalized = input.email.trim().toLowerCase();
  const displayName = input.displayName?.trim() ?? "";

  if (!normalized || !input.password) {
    throw new Error("INVALID_INPUT");
  }

  if (
    !isPasswordStrongEnough(input.password, {
      email: normalized,
      allowEmailLocal: input.allowEmailLocal,
    })
  ) {
    throw new Error("WEAK_PASSWORD");
  }

  await assertPasswordNotBreached(input.password);

  const passwordHash = await hashPassword(input.password);

  // The `users` table is not RLS-protected, so the service connection can
  // create the auth row directly.
  const user = await withServiceDb(async (db) => {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);

    if (existing) {
      throw new Error("EMAIL_EXISTS");
    }

    const markVerified = input.markEmailVerified !== false;
    const [created] = await db
      .insert(users)
      .values({
        email: normalized,
        name: displayName,
        emailVerified: markVerified ? new Date() : null,
        passwordHash,
      })
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        emailVerified: users.emailVerified,
      });

    return created;
  });

  const skipSignupTrial = input.householdInviteToken
    ? await hasLivePendingHouseholdInviteForEmail(
        normalized,
        input.householdInviteToken,
      ).catch(() => false)
    : false;

  await bootstrapNewCaptainAccount(user.id, {
    email: normalized,
    displayName,
    locale: input.locale,
    captainFocus: input.captainFocus,
    skipSignupTrial,
  });

  return user;
}

export async function setCaptainPassword(
  email: string,
  password: string,
  options: { allowEmailLocal?: boolean } = {},
): Promise<boolean> {
  const normalized = email.trim().toLowerCase();

  if (
    !isPasswordStrongEnough(password, {
      email: normalized,
      allowEmailLocal: options.allowEmailLocal,
    })
  ) {
    throw new Error("WEAK_PASSWORD");
  }
  await assertPasswordNotBreached(password);

  const passwordHash = await hashPassword(password);

  const updated = await withServiceDbTransaction(async (db) => {
    const result = await db
      .update(users)
      .set({
        passwordHash,
        tokenVersion: sql`${users.tokenVersion} + 1`,
      })
      .where(eq(users.email, normalized))
      .returning({ id: users.id });

    const row = result[0];
    if (row) {
      await deleteOutstandingVerificationTokens(db, normalized);
      await deleteOpenEmailChange(db, row.id);
      const { revokeActiveCaptainSessions } = await import(
        "@/lib/auth/captain-sessions"
      );
      await revokeActiveCaptainSessions(db, row.id);
    }
    return row ?? null;
  });
  if (updated) invalidateUserTokenVersionCache(updated.id);
  return updated != null;
}
