import "server-only";

import { and, eq, isNull, ne, sql } from "drizzle-orm";

import {
  archiveHouseholdBillingSnapshot,
  purgeOperationalHouseholdBilling,
} from "@/lib/billing/archive-household-billing";
import { rekeyHouseholdBookBeforeDelete } from "@/lib/captain/crypto/rekey-household-book-before-delete";
import {
  safeCaptureAccountDeleteMailContext,
  safeNotifyAccountDeleted,
} from "@/lib/captain/profile/account-delete-email";
import { shouldShowHouseholdDisband } from "@/lib/captain/profile/data-danger-shared";
import {
  type CaptainDb,
  withServiceDb,
  withServiceDbTransaction,
} from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  accounts,
  householdInvites,
  householdMembers,
  households,
} from "@/lib/db/schema";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import { revalidateEntitlementsForUsers } from "@/lib/entitlements/invalidate-entitlements-cache";
import {
  assertCanManageMembers,
  assertHouseholdMember,
  getActorHouseholdRole,
  HouseholdAccessError,
} from "@/lib/household/access";
import { HouseholdMemberError } from "@/lib/household/household-member-error";
import {
  countPendingInvitesForHousehold,
  lockHouseholdSeats,
} from "@/lib/household/invites";
import { countHouseholdMembers } from "@/lib/household/members";
import { insertClosedMembershipWindows } from "@/lib/household/membership-history";
import {
  assignableRolesForActor,
  canActorChangeMemberRole,
  canActorRemoveMember,
  canEndHouseholdSharing,
  canLeaveHousehold,
  type HouseholdRole,
  INVITE_ROLES,
  type InviteRole,
} from "@/lib/household/roles-shared";
import { logger } from "@/lib/logger";

export { HouseholdMemberError };

function normalizeAssignableRole(role: string): InviteRole | null {
  if (INVITE_ROLES.includes(role as InviteRole)) {
    return role as InviteRole;
  }
  return null;
}

async function getMemberContext(
  householdId: string,
  targetUserId: string,
): Promise<{
  userId: string;
  role: HouseholdRole;
  isOwner: boolean;
  email: string;
} | null> {
  return withServiceDb(async (db) => {
    const [household] = await db
      .select({ ownerId: households.ownerId })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1);

    if (!household) return null;

    const [row] = await db
      .select({
        userId: householdMembers.userId,
        role: householdMembers.role,
        email: users.email,
      })
      .from(householdMembers)
      .innerJoin(users, eq(householdMembers.userId, users.id))
      .where(
        and(
          eq(householdMembers.householdId, householdId),
          eq(householdMembers.userId, targetUserId),
        ),
      )
      .limit(1);

    if (!row) return null;

    const isOwner = row.userId === household.ownerId;
    const role: HouseholdRole = isOwner
      ? "owner"
      : row.role === "admin" || row.role === "member"
        ? row.role
        : "viewer";

    return {
      userId: row.userId,
      role,
      isOwner,
      email: row.email,
    };
  });
}

export async function updateHouseholdMemberRole(input: {
  actorUserId: string;
  householdId: string;
  targetUserId: string;
  role: InviteRole;
}): Promise<void> {
  const actorRole = await assertCanManageMembers(
    input.actorUserId,
    input.householdId,
  );

  const assignable = assignableRolesForActor(actorRole);
  if (!assignable.includes(input.role)) {
    throw new HouseholdMemberError(
      "INVALID_ROLE",
      "You cannot assign that role.",
    );
  }

  const target = await getMemberContext(input.householdId, input.targetUserId);
  if (!target) {
    throw new HouseholdMemberError("NOT_FOUND", "Member not found.");
  }

  if (
    !canActorChangeMemberRole({
      actorRole,
      actorUserId: input.actorUserId,
      targetUserId: input.targetUserId,
      targetRole: target.role,
      targetIsOwner: target.isOwner,
    })
  ) {
    throw new HouseholdMemberError(
      "FORBIDDEN",
      "You do not have permission to change this member's role.",
    );
  }

  await withServiceDb(async (db) => {
    await db
      .update(householdMembers)
      .set({ role: input.role })
      .where(
        and(
          eq(householdMembers.householdId, input.householdId),
          eq(householdMembers.userId, input.targetUserId),
        ),
      );
  });
}

async function revokePendingInvitesForEmail(
  householdId: string,
  email: string,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await withServiceDb(async (db) => {
    await db
      .update(householdInvites)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(householdInvites.householdId, householdId),
          sql`lower(${householdInvites.email}) = ${normalized}`,
          isNull(householdInvites.acceptedAt),
          isNull(householdInvites.revokedAt),
        ),
      );
  });
}

export async function removeHouseholdMember(input: {
  actorUserId: string;
  householdId: string;
  targetUserId: string;
}): Promise<void> {
  const actorRole = await assertCanManageMembers(
    input.actorUserId,
    input.householdId,
  );

  const target = await getMemberContext(input.householdId, input.targetUserId);
  if (!target) {
    throw new HouseholdMemberError("NOT_FOUND", "Member not found.");
  }

  if (
    !canActorRemoveMember({
      actorRole,
      actorUserId: input.actorUserId,
      targetUserId: input.targetUserId,
      targetRole: target.role,
      targetIsOwner: target.isOwner,
    })
  ) {
    throw new HouseholdMemberError(
      "FORBIDDEN",
      "You cannot remove this member.",
    );
  }

  await withServiceDbTransaction(async (db) => {
    await deleteMembershipAndKeepWindow(
      db,
      input.householdId,
      input.targetUserId,
    );
  });

  await revokePendingInvitesForEmail(input.householdId, target.email);
  await restorePersonalHouseholdAfterLeave(input.targetUserId);
  await revalidateEntitlementsForUsers([input.actorUserId, input.targetUserId]);
}

export async function leaveHousehold(input: {
  userId: string;
  householdId: string;
}): Promise<void> {
  const actorRole = await assertHouseholdMember(
    input.userId,
    input.householdId,
  );
  const target = await getMemberContext(input.householdId, input.userId);
  if (!target) {
    throw new HouseholdMemberError("NOT_FOUND", "Membership not found.");
  }

  if (!canLeaveHousehold(actorRole, target.isOwner)) {
    throw new HouseholdMemberError(
      "OWNER_PROTECTED",
      "Owners must transfer ownership before leaving.",
    );
  }

  await withServiceDbTransaction(async (db) => {
    await deleteMembershipAndKeepWindow(db, input.householdId, input.userId);
  });

  await revokePendingInvitesForEmail(input.householdId, target.email);
  await restorePersonalHouseholdAfterLeave(input.userId);
  await revalidateEntitlementsForUsers([input.userId]);
}

export async function endHouseholdSharing(input: {
  actorUserId: string;
  householdId: string;
}): Promise<void> {
  const actorRole = await getActorHouseholdRole(
    input.actorUserId,
    input.householdId,
  );
  if (actorRole !== "owner") {
    throw new HouseholdMemberError(
      "FORBIDDEN",
      "Only the owner can end sharing.",
    );
  }

  const [memberCount, pendingInviteCount] = await Promise.all([
    countHouseholdMembers(input.householdId),
    countPendingInvitesForHousehold(input.householdId),
  ]);

  if (
    !canEndHouseholdSharing({
      actorRole,
      memberCount,
      pendingInviteCount,
    })
  ) {
    throw new HouseholdMemberError(
      "END_SHARING_EMPTY",
      "There is no shared membership to end.",
    );
  }

  const removedUserIds = await withServiceDbTransaction(async (db) => {
    // Seat lock: an invite accepted mid-way cannot slip in after the revoke.
    await lockHouseholdSeats(db, input.householdId);
    await db
      .update(householdInvites)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(householdInvites.householdId, input.householdId),
          isNull(householdInvites.acceptedAt),
          isNull(householdInvites.revokedAt),
        ),
      );

    const removed = await db
      .delete(householdMembers)
      .where(
        and(
          eq(householdMembers.householdId, input.householdId),
          ne(householdMembers.userId, input.actorUserId),
        ),
      )
      .returning({
        userId: householdMembers.userId,
        joinedAt: householdMembers.joinedAt,
      });
    const leftAt = new Date();
    await insertClosedMembershipWindows(
      db,
      removed.map((row) => ({
        householdId: input.householdId,
        userId: row.userId,
        joinedAt: row.joinedAt,
        leftAt,
      })),
    );
    return removed.map((row) => row.userId);
  });

  await Promise.all(
    removedUserIds.map((userId) => restorePersonalHouseholdAfterLeave(userId)),
  );
  await revalidateEntitlementsForUsers([input.actorUserId, ...removedUserIds]);
}

/** Drop the live seat and keep the join/leave window for pool attribution. */
async function deleteMembershipAndKeepWindow(
  db: CaptainDb,
  householdId: string,
  userId: string,
): Promise<void> {
  const removed = await db
    .delete(householdMembers)
    .where(
      and(
        eq(householdMembers.householdId, householdId),
        eq(householdMembers.userId, userId),
      ),
    )
    .returning({
      userId: householdMembers.userId,
      joinedAt: householdMembers.joinedAt,
    });
  const leftAt = new Date();
  await insertClosedMembershipWindows(
    db,
    removed.map((row) => ({
      householdId,
      userId: row.userId,
      joinedAt: row.joinedAt,
      leftAt,
    })),
  );
}

/** Invite-first partners may have no owned shell — recreate one after leave. */
async function restorePersonalHouseholdAfterLeave(
  userId: string,
): Promise<void> {
  try {
    await ensurePersonalHousehold(userId);
  } catch (error) {
    logger.warn("household.leave.ensure_personal_failed", {
      userId,
      message: error instanceof Error ? error.message : "unknown",
    });
    throw error;
  }
}

export async function transferHouseholdOwnership(input: {
  actorUserId: string;
  householdId: string;
  newOwnerUserId: string;
}): Promise<void> {
  const actorRole = await getActorHouseholdRole(
    input.actorUserId,
    input.householdId,
  );
  if (actorRole !== "owner") {
    throw new HouseholdMemberError(
      "FORBIDDEN",
      "Only the current owner can transfer ownership.",
    );
  }

  if (input.actorUserId === input.newOwnerUserId) {
    throw new HouseholdMemberError(
      "INVALID_ROLE",
      "Choose a different member as the new owner.",
    );
  }

  // Captain portfolio/budget/logbook rows are keyed by user_id, and data-scope
  // follows households.ownerId. Re-pointing ownerId without rekeying those rows
  // orphans the entire treasury under the previous owner. Block until a full
  // data migration exists (do not partial-update roles only).
  void input.newOwnerUserId;
  void input.householdId;
  throw new HouseholdMemberError(
    "FORBIDDEN",
    "Ownership transfer is temporarily unavailable. Portfolio data is tied to the current owner account; contact support if you need to change ownership.",
  );
}

export async function deleteHousehold(input: {
  actorUserId: string;
  householdId: string;
  confirmName: string;
}): Promise<void> {
  const actorRole = await getActorHouseholdRole(
    input.actorUserId,
    input.householdId,
  );
  if (actorRole !== "owner") {
    throw new HouseholdMemberError(
      "FORBIDDEN",
      "Only the owner can delete the household.",
    );
  }

  const [household] = await withServiceDb(async (db) =>
    db
      .select({ name: households.name })
      .from(households)
      .where(eq(households.id, input.householdId))
      .limit(1),
  );

  if (!household) {
    throw new HouseholdMemberError("NOT_FOUND", "Household not found.");
  }

  if (household.name.trim() !== input.confirmName.trim()) {
    throw new HouseholdMemberError(
      "CONFIRM_MISMATCH",
      "Confirmation name does not match the household name.",
    );
  }

  // Match UI: pure solo shells use Profile data wipe / account delete instead.
  const [memberCount, pendingInviteCount] = await Promise.all([
    countHouseholdMembers(input.householdId),
    countPendingInvitesForHousehold(input.householdId),
  ]);
  if (
    !shouldShowHouseholdDisband({
      isOwner: true,
      memberCount,
      pendingInviteCount,
    })
  ) {
    throw new HouseholdMemberError(
      "DISBAND_NOT_ALLOWED",
      "A solo household cannot be disbanded here. Clear data or delete your account under Profile.",
    );
  }

  const [owner] = await withServiceDb(async (db) =>
    db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, input.actorUserId))
      .limit(1),
  );
  const mailContext = await safeCaptureAccountDeleteMailContext({
    ownerUserId: input.actorUserId,
    ownerEmail: owner?.email ?? "",
    householdIds: [input.householdId],
  });

  await withServiceDb(async (db) => {
    await db.transaction(async (tx) => {
      await archiveHouseholdBillingSnapshot(tx, input.householdId);
    });
  });

  const { cancelHouseholdStripeSubscription } = await import(
    "@/lib/billing/cancel-household-subscription"
  );
  await cancelHouseholdStripeSubscription(input.householdId);

  await withServiceDb(async (db) => {
    await db.transaction(async (tx) => {
      await rekeyHouseholdBookBeforeDelete(tx, {
        householdId: input.householdId,
      });
      await tx
        .update(accounts)
        .set({ householdId: null })
        .where(eq(accounts.householdId, input.householdId));
      await purgeOperationalHouseholdBilling(tx, input.householdId);
      await tx.delete(households).where(eq(households.id, input.householdId));
    });
  });

  safeNotifyAccountDeleted({
    context: mailContext,
    ownerKind: "self_household",
    householdName: household.name,
  });
}

export function mapHouseholdMemberError(error: unknown): {
  status: number;
  message: string;
} {
  if (error instanceof HouseholdMemberError) {
    const status =
      error.code === "NOT_FOUND"
        ? 404
        : error.code === "CONFIRM_MISMATCH" ||
            error.code === "INVALID_ROLE" ||
            error.code === "DISBAND_NOT_ALLOWED" ||
            error.code === "END_SHARING_EMPTY"
          ? 400
          : 403;
    return { status, message: error.message };
  }
  if (error instanceof HouseholdAccessError) {
    return {
      status: error.code === "NOT_FOUND" ? 404 : 403,
      message: error.message,
    };
  }
  return { status: 500, message: "Request failed." };
}

export function parseMemberRoleInput(role: string): InviteRole {
  const parsed = normalizeAssignableRole(role);
  if (!parsed) {
    throw new HouseholdMemberError("INVALID_ROLE", "Invalid role.");
  }
  return parsed;
}
