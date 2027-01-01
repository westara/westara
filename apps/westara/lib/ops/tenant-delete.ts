import "server-only";

import { and, eq, ne, sql } from "drizzle-orm";
import { deletePosthogPersonsForAccount } from "@/lib/analytics/posthog-person-delete";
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
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { households } from "@/lib/db/domain-schema";
import { accounts } from "@/lib/db/schema";
import { isStaffUser } from "@/lib/ops/staff-roles";
import {
  emailsMatchForTenantDelete,
  evaluateOwnerAccountDeleteGuards,
  phraseMatchesForTenantDelete,
} from "@/lib/ops/tenant-delete-shared";

export type OpsTenantDeleteErrorCode =
  | "NOT_FOUND"
  | "CONFIRM_EMAIL"
  | "CONFIRM_PHRASE"
  | "SELF_DELETE"
  | "STAFF_OWNER"
  | "OTHER_OWNED_HOUSEHOLDS"
  | "STRIPE_CANCEL_FAILED"
  | "HOUSEHOLD_PURGE_FAILED";

export class OpsTenantDeleteError extends Error {
  readonly code: OpsTenantDeleteErrorCode;

  constructor(code: OpsTenantDeleteErrorCode, message: string) {
    super(message);
    this.name = "OpsTenantDeleteError";
    this.code = code;
  }
}

export type OpsTenantDeleteResult = {
  householdId: string | null;
  householdName: string | null;
  ownerUserId: string;
  ownerEmail: string;
  householdDeleted: boolean;
  ownerAccountDeleted: boolean;
};

async function countOtherOwnedHouseholds(
  ownerUserId: string,
  excludeHouseholdId: string | null,
): Promise<number> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select({ id: households.id })
      .from(households)
      .where(
        excludeHouseholdId
          ? and(
              eq(households.ownerId, ownerUserId),
              ne(households.id, excludeHouseholdId),
            )
          : eq(households.ownerId, ownerUserId),
      );
    return rows.length;
  });
}

async function loadOwnerById(ownerUserId: string): Promise<{
  id: string;
  email: string;
} | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, ownerUserId))
      .limit(1);
    return row ?? null;
  });
}

async function loadHouseholdWithOwner(householdId: string): Promise<{
  householdId: string;
  householdName: string;
  ownerUserId: string;
  ownerEmail: string;
} | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        householdId: households.id,
        householdName: households.name,
        ownerUserId: households.ownerId,
        ownerEmail: users.email,
      })
      .from(households)
      .innerJoin(users, eq(households.ownerId, users.id))
      .where(eq(households.id, householdId))
      .limit(1);
    return row ?? null;
  });
}

async function purgeHouseholdOperational(
  householdId: string,
  departingUserId?: string | null,
): Promise<void> {
  await withServiceDb(async (db) => {
    await db.transaction(async (tx) => {
      await archiveHouseholdBillingSnapshot(tx, householdId);
    });
  });

  try {
    await cancelHouseholdStripeSubscription(householdId);
  } catch (err) {
    throw new OpsTenantDeleteError(
      "STRIPE_CANCEL_FAILED",
      err instanceof Error
        ? err.message
        : "Could not cancel the active Stripe subscription.",
    );
  }

  try {
    await withServiceDb(async (db) => {
      await db.transaction(async (tx) => {
        await rekeyHouseholdBookBeforeDelete(tx, {
          householdId,
          departingUserId,
        });
        await tx
          .update(accounts)
          .set({ householdId: null })
          .where(eq(accounts.householdId, householdId));
        await purgeOperationalHouseholdBilling(tx, householdId);
        await tx.delete(households).where(eq(households.id, householdId));
      });
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Surface FK / constraint failures as a clear ops error instead of a generic 500.
    if (
      /foreign key|restrict|violates|still referenced/i.test(message) ||
      (err as { code?: string } | null)?.code === "23503"
    ) {
      throw new OpsTenantDeleteError(
        "HOUSEHOLD_PURGE_FAILED",
        `Could not delete household (database constraint): ${message.slice(0, 200)}`,
      );
    }
    throw err;
  }
}

async function purgeOwnerUserAccount(ownerUserId: string): Promise<void> {
  // Revoke JWTs before row delete so proxy tokenVersion checks fail immediately
  // (JWT strategy cannot clear cookies on other devices).
  try {
    const { bumpUserTokenVersion, invalidateUserTokenVersionCache } =
      await import("@/lib/auth/token-version");
    await bumpUserTokenVersion(ownerUserId);
    invalidateUserTokenVersionCache(ownerUserId);
  } catch {
    // Best-effort — missing-user sentinel also invalidates after delete.
  }

  // audit_log.user_id → profiles has no ON DELETE CASCADE for some historical rows.
  await withOwnerDb(async (db) => {
    await releaseNotesConsentProofForAccountDelete(db, ownerUserId);
    await deleteAccountVerificationTokens(db, ownerUserId);
    await db.delete(users).where(eq(users.id, ownerUserId));
  });

  try {
    const { invalidateUserTokenVersionCache } = await import(
      "@/lib/auth/token-version"
    );
    invalidateUserTokenVersionCache(ownerUserId);
  } catch {
    // ignore
  }
}

function assertConfirmations(input: {
  expectedEmail: string;
  confirmEmail: string;
  confirmPhrase: string;
}): void {
  if (!emailsMatchForTenantDelete(input.expectedEmail, input.confirmEmail)) {
    throw new OpsTenantDeleteError(
      "CONFIRM_EMAIL",
      "Confirmation email does not match the owner email.",
    );
  }
  if (!phraseMatchesForTenantDelete(input.confirmPhrase)) {
    throw new OpsTenantDeleteError(
      "CONFIRM_PHRASE",
      "Type DELETE (all caps) to confirm permanent deletion.",
    );
  }
}

/**
 * Permanently delete a household from Ops (billing archived, Stripe cancelled).
 * Optionally also deletes the owner user account when safe.
 */
export async function deleteOpsTenant(input: {
  actorUserId: string;
  householdId: string;
  confirmEmail: string;
  confirmPhrase: string;
  deleteOwnerAccount: boolean;
}): Promise<OpsTenantDeleteResult> {
  const household = await loadHouseholdWithOwner(input.householdId);
  if (!household) {
    throw new OpsTenantDeleteError("NOT_FOUND", "Household not found.");
  }

  assertConfirmations({
    expectedEmail: household.ownerEmail,
    confirmEmail: input.confirmEmail,
    confirmPhrase: input.confirmPhrase,
  });

  if (input.actorUserId === household.ownerUserId) {
    throw new OpsTenantDeleteError(
      "SELF_DELETE",
      "You cannot delete a household you own from Ops.",
    );
  }

  let ownerAccountDeleted = false;

  if (input.deleteOwnerAccount) {
    const ownerIsStaff = await isStaffUser(household.ownerUserId);
    const otherOwned = await countOtherOwnedHouseholds(
      household.ownerUserId,
      household.householdId,
    );
    const decision = evaluateOwnerAccountDeleteGuards({
      actorUserId: input.actorUserId,
      ownerUserId: household.ownerUserId,
      ownerIsStaff,
      otherOwnedHouseholdCount: otherOwned,
    });
    if (!decision.ok) {
      throw new OpsTenantDeleteError(decision.code, decision.message);
    }
  }

  const mailContext = await safeCaptureAccountDeleteMailContext({
    ownerUserId: household.ownerUserId,
    ownerEmail: household.ownerEmail,
    householdIds: [household.householdId],
  });

  await purgeHouseholdOperational(
    household.householdId,
    input.deleteOwnerAccount ? household.ownerUserId : null,
  );

  if (input.deleteOwnerAccount) {
    await purgeOwnerUserAccount(household.ownerUserId);
    ownerAccountDeleted = true;
  }

  // Household-keyed (h_) events always go; the owner's u_ id only with the account.
  await deletePosthogPersonsForAccount({
    userId: ownerAccountDeleted ? household.ownerUserId : null,
    householdIds: [household.householdId],
  });

  safeNotifyAccountDeleted({
    context: mailContext,
    ownerKind: ownerAccountDeleted ? "ops_account" : "ops_household",
    householdName: household.householdName,
  });

  return {
    householdId: household.householdId,
    householdName: household.householdName,
    ownerUserId: household.ownerUserId,
    ownerEmail: household.ownerEmail,
    householdDeleted: true,
    ownerAccountDeleted,
  };
}

/**
 * Delete an owner account that has no remaining owned households
 * (e.g. abandoned registration / testing clean slate).
 */
export async function deleteOpsOwnerAccount(input: {
  actorUserId: string;
  ownerUserId: string;
  confirmEmail: string;
  confirmPhrase: string;
}): Promise<OpsTenantDeleteResult> {
  const owner = await loadOwnerById(input.ownerUserId);
  if (!owner) {
    throw new OpsTenantDeleteError("NOT_FOUND", "User not found.");
  }

  assertConfirmations({
    expectedEmail: owner.email,
    confirmEmail: input.confirmEmail,
    confirmPhrase: input.confirmPhrase,
  });

  const ownedCount = await countOtherOwnedHouseholds(owner.id, null);
  const ownedHouseholdIds: string[] = [];
  if (ownedCount > 0) {
    throw new OpsTenantDeleteError(
      "OTHER_OWNED_HOUSEHOLDS",
      `User still owns ${ownedCount} household${ownedCount === 1 ? "" : "s"}. Delete those households first from tenant search.`,
    );
  }

  const ownerIsStaff = await isStaffUser(owner.id);
  const decision = evaluateOwnerAccountDeleteGuards({
    actorUserId: input.actorUserId,
    ownerUserId: owner.id,
    ownerIsStaff,
    otherOwnedHouseholdCount: 0,
  });
  if (!decision.ok) {
    throw new OpsTenantDeleteError(decision.code, decision.message);
  }

  const mailContext = await safeCaptureAccountDeleteMailContext({
    ownerUserId: owner.id,
    ownerEmail: owner.email,
    householdIds: [],
  });

  await purgeOwnerUserAccount(owner.id);
  // No owned households remain (guard above); households deleted earlier
  // were cleaned up by their own deleteOpsTenant / deleteCaptainAccount call.
  await deletePosthogPersonsForAccount({
    userId: owner.id,
    householdIds: ownedHouseholdIds,
  });

  safeNotifyAccountDeleted({
    context: mailContext,
    ownerKind: "ops_account",
  });

  return {
    householdId: null,
    householdName: null,
    ownerUserId: owner.id,
    ownerEmail: owner.email,
    householdDeleted: false,
    ownerAccountDeleted: true,
  };
}

export function mapOpsTenantDeleteError(error: unknown): {
  status: number;
  message: string;
  code?: OpsTenantDeleteErrorCode;
} {
  if (error instanceof OpsTenantDeleteError) {
    const status =
      error.code === "NOT_FOUND"
        ? 404
        : error.code === "CONFIRM_EMAIL" || error.code === "CONFIRM_PHRASE"
          ? 400
          : error.code === "STRIPE_CANCEL_FAILED" ||
              error.code === "HOUSEHOLD_PURGE_FAILED"
            ? 409
            : 403;
    return { status, message: error.message, code: error.code };
  }
  return { status: 500, message: "Could not delete tenant." };
}

/** Exact email match users who own no household — for Ops clean-slate wipe. */
export async function searchOpsOrphanOwners(query: string): Promise<
  Array<{
    userId: string;
    email: string;
    name: string | null;
    lastSeenAt: string | null;
  }>
> {
  const q = query.trim().toLowerCase();
  if (!q.includes("@") || q.length < 5) return [];

  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        userId: users.id,
        email: users.email,
        name: users.name,
        lastSeenAt: users.lastSeenAt,
      })
      .from(users)
      .where(sql`lower(${users.email}) = ${q}`)
      .limit(5);

    const orphans: Array<{
      userId: string;
      email: string;
      name: string | null;
      lastSeenAt: string | null;
    }> = [];

    for (const row of rows) {
      const owned = await db
        .select({ id: households.id })
        .from(households)
        .where(eq(households.ownerId, row.userId))
        .limit(1);
      if (owned.length === 0) {
        orphans.push({
          userId: row.userId,
          email: row.email,
          name: row.name,
          lastSeenAt:
            row.lastSeenAt instanceof Date
              ? row.lastSeenAt.toISOString()
              : row.lastSeenAt
                ? new Date(row.lastSeenAt).toISOString()
                : null,
        });
      }
    }
    return orphans;
  });
}
