import "server-only";

import { eq } from "drizzle-orm";
import { deletePosthogPersonsForAccount } from "@/lib/analytics/posthog-person-delete";
import { verifyPasswordSafe } from "@/lib/auth/password";
import { deleteAccountVerificationTokens } from "@/lib/auth/verification-token-cleanup";
import {
  archiveHouseholdBillingSnapshot,
  purgeOperationalHouseholdBilling,
} from "@/lib/billing/archive-household-billing";
import { cancelHouseholdStripeSubscription } from "@/lib/billing/cancel-household-subscription";
import { releaseNotesConsentProofForAccountDelete } from "@/lib/captain/comms/notes-consent-retention";
import { rekeyHouseholdBookBeforeDelete } from "@/lib/captain/crypto/rekey-household-book-before-delete";
import {
  safeCaptureAccountDeleteMailContext,
  safeNotifyAccountDeleted,
} from "@/lib/captain/profile/account-delete-email";
import {
  DELETE_ACCOUNT_CONFIRM_PHRASE,
  phraseMatchesDeleteAccount,
} from "@/lib/captain/profile/data-danger-shared";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { households } from "@/lib/db/domain-schema";
import { accounts } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { isStaffUser } from "@/lib/ops/staff-roles";
import { emailsMatchForTenantDelete } from "@/lib/ops/tenant-delete-shared";

export type CaptainAccountDeleteErrorCode =
  | "NOT_FOUND"
  | "CONFIRM_EMAIL"
  | "CONFIRM_PHRASE"
  | "CONFIRM_PASSWORD"
  | "STAFF_ACCOUNT"
  | "STRIPE_CANCEL_FAILED"
  | "HOUSEHOLD_PURGE_FAILED";

export class CaptainAccountDeleteError extends Error {
  readonly code: CaptainAccountDeleteErrorCode;

  constructor(code: CaptainAccountDeleteErrorCode, message: string) {
    super(message);
    this.name = "CaptainAccountDeleteError";
    this.code = code;
  }
}

export type CaptainAccountDeleteResult = {
  userId: string;
  email: string;
  householdsDeleted: number;
  redirectTo: string;
};

async function loadUserAuth(userId: string): Promise<{
  id: string;
  email: string;
  passwordHash: string | null;
} | null> {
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

async function listOwnedHouseholdIds(ownerUserId: string): Promise<string[]> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select({ id: households.id })
      .from(households)
      .where(eq(households.ownerId, ownerUserId));
    return rows.map((r) => r.id);
  });
}

async function purgeOwnedHousehold(
  householdId: string,
  ownerUserId: string,
): Promise<void> {
  logger.info("account_delete.household.archive_start", {
    userId: ownerUserId,
    householdId,
  });

  await withServiceDb(async (db) => {
    await db.transaction(async (tx) => {
      await archiveHouseholdBillingSnapshot(tx, householdId);
    });
  });

  try {
    logger.info("account_delete.household.stripe_cancel_start", {
      userId: ownerUserId,
      householdId,
    });
    await cancelHouseholdStripeSubscription(householdId);
  } catch (err) {
    logger.error("account_delete.household.stripe_cancel_failed", {
      userId: ownerUserId,
      householdId,
      message: err instanceof Error ? err.message : String(err),
    });
    throw new CaptainAccountDeleteError(
      "STRIPE_CANCEL_FAILED",
      err instanceof Error
        ? err.message
        : "Could not cancel the active Stripe subscription.",
    );
  }

  try {
    logger.info("account_delete.household.purge_start", {
      userId: ownerUserId,
      householdId,
    });
    await withServiceDb(async (db) => {
      await db.transaction(async (tx) => {
        await rekeyHouseholdBookBeforeDelete(tx, {
          householdId,
          departingUserId: ownerUserId,
        });
        await tx
          .update(accounts)
          .set({ householdId: null })
          .where(eq(accounts.householdId, householdId));
        await purgeOperationalHouseholdBilling(tx, householdId);
        await tx.delete(households).where(eq(households.id, householdId));
      });
    });
    logger.info("account_delete.household.purge_ok", {
      userId: ownerUserId,
      householdId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("account_delete.household.purge_failed", {
      userId: ownerUserId,
      householdId,
      message,
    });
    if (
      /foreign key|restrict|violates|still referenced/i.test(message) ||
      (err as { code?: string } | null)?.code === "23503"
    ) {
      throw new CaptainAccountDeleteError(
        "HOUSEHOLD_PURGE_FAILED",
        `Could not delete household (database constraint): ${message.slice(0, 200)}`,
      );
    }
    throw err;
  }
}

async function purgeCaptainUserAccount(userId: string): Promise<void> {
  logger.info("account_delete.user.purge_start", { userId });

  try {
    const { bumpUserTokenVersion, invalidateUserTokenVersionCache } =
      await import("@/lib/auth/token-version");
    await bumpUserTokenVersion(userId);
    invalidateUserTokenVersionCache(userId);
  } catch {
    // Best-effort — missing-user sentinel also invalidates after delete.
  }

  await withOwnerDb(async (db) => {
    await releaseNotesConsentProofForAccountDelete(db, userId);
    await deleteAccountVerificationTokens(db, userId);
    await db.delete(users).where(eq(users.id, userId));
  });

  try {
    const { invalidateUserTokenVersionCache } = await import(
      "@/lib/auth/token-version"
    );
    invalidateUserTokenVersionCache(userId);
  } catch {
    // ignore
  }

  logger.info("account_delete.user.purge_ok", { userId });
}

/**
 * Captain self-service full account deletion (GDPR-style exit).
 * Archives billing + cancels Stripe for owned households, then deletes the user.
 * Password required when the account has a password hash.
 */
export async function deleteCaptainAccount(input: {
  userId: string;
  confirmEmail: string;
  confirmPhrase: string;
  currentPassword?: string | null;
}): Promise<CaptainAccountDeleteResult> {
  const user = await loadUserAuth(input.userId);
  if (!user) {
    throw new CaptainAccountDeleteError("NOT_FOUND", "Account not found.");
  }

  if (!emailsMatchForTenantDelete(user.email, input.confirmEmail)) {
    throw new CaptainAccountDeleteError(
      "CONFIRM_EMAIL",
      "Confirmation email does not match your sign-in email.",
    );
  }

  if (!phraseMatchesDeleteAccount(input.confirmPhrase)) {
    throw new CaptainAccountDeleteError(
      "CONFIRM_PHRASE",
      `Type ${DELETE_ACCOUNT_CONFIRM_PHRASE} (all caps) to confirm permanent deletion.`,
    );
  }

  if (user.passwordHash) {
    const password = input.currentPassword?.trim() ?? "";
    if (!password) {
      throw new CaptainAccountDeleteError(
        "CONFIRM_PASSWORD",
        "Enter your current password to delete this account.",
      );
    }
    const valid = await verifyPasswordSafe(password, user.passwordHash);
    if (!valid) {
      throw new CaptainAccountDeleteError(
        "CONFIRM_PASSWORD",
        "Current password is incorrect.",
      );
    }
  }

  if (await isStaffUser(input.userId)) {
    throw new CaptainAccountDeleteError(
      "STAFF_ACCOUNT",
      "Staff accounts cannot self-delete. Contact another operator to revoke staff access first.",
    );
  }

  const ownedHouseholdIds = await listOwnedHouseholdIds(input.userId);
  logger.info("account_delete.start", {
    userId: input.userId,
    householdCount: ownedHouseholdIds.length,
    householdIds: ownedHouseholdIds,
  });

  const mailContext = await safeCaptureAccountDeleteMailContext({
    ownerUserId: input.userId,
    ownerEmail: user.email,
    householdIds: ownedHouseholdIds,
  });

  for (const householdId of ownedHouseholdIds) {
    await purgeOwnedHousehold(householdId, input.userId);
  }

  // Detach any remaining account.household_id links (edge cases) before user cascade.
  await withServiceDb(async (db) => {
    await db
      .update(accounts)
      .set({ householdId: null })
      .where(eq(accounts.userId, input.userId));
  });

  await purgeCaptainUserAccount(input.userId);

  // Best-effort PostHog person/event deletion (never throws, never blocks).
  await deletePosthogPersonsForAccount({
    userId: input.userId,
    householdIds: ownedHouseholdIds,
  });

  safeNotifyAccountDeleted({
    context: mailContext,
    ownerKind: "self_account",
  });

  return {
    userId: input.userId,
    email: user.email,
    householdsDeleted: ownedHouseholdIds.length,
    redirectTo: "/login",
  };
}

export function mapCaptainAccountDeleteError(error: unknown): {
  status: number;
  message: string;
  code?: CaptainAccountDeleteErrorCode;
} {
  if (error instanceof CaptainAccountDeleteError) {
    const status =
      error.code === "NOT_FOUND"
        ? 404
        : error.code === "CONFIRM_EMAIL" ||
            error.code === "CONFIRM_PHRASE" ||
            error.code === "CONFIRM_PASSWORD"
          ? 400
          : error.code === "STRIPE_CANCEL_FAILED" ||
              error.code === "HOUSEHOLD_PURGE_FAILED"
            ? 409
            : 403;
    return { status, message: error.message, code: error.code };
  }
  return { status: 500, message: "Could not delete account." };
}
