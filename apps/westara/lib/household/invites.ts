import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import {
  buildHouseholdInviteUrl,
  canSendHouseholdInviteEmail,
  sendHouseholdInviteEmail,
} from "@/lib/auth/household-invite-email";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { resolveCaptainDisplayName } from "@/lib/captain/profile/user-display";
import {
  type CaptainDb,
  withServiceDb,
  withServiceDbTransaction,
  withUserDb,
} from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  householdInvites,
  householdMembers,
  households,
  profiles,
} from "@/lib/db/schema";
import { isSovereign } from "@/lib/deployment/mode";
import { EntitlementError } from "@/lib/entitlements/access";
import {
  assertHouseholdFeature,
  assertHouseholdQuota,
  entitlementHttpStatus,
} from "@/lib/entitlements/enforce";
import {
  assertCanManageMembers,
  HouseholdAccessError,
} from "@/lib/household/access";
import { HouseholdMemberError } from "@/lib/household/household-member-error";
import {
  countSeatHoldingInvites,
  householdSeatsInUse,
} from "@/lib/household/household-seats-shared";
import type { HouseholdInviteRow } from "@/lib/household/household-shared";
import {
  assignableRolesForActor,
  INVITE_ROLES,
  type InviteRole,
} from "@/lib/household/roles-shared";
import { logger } from "@/lib/logger";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class HouseholdInviteError extends Error {
  readonly code:
    | "DUPLICATE"
    | "ALREADY_MEMBER"
    | "INVALID"
    | "EXPIRED"
    | "EMAIL_MISMATCH"
    | "EMAIL_NOT_CONFIGURED"
    | "EMAIL_SEND_FAILED";

  constructor(code: HouseholdInviteError["code"], message: string) {
    super(message);
    this.name = "HouseholdInviteError";
    this.code = code;
  }
}

export async function countPendingInvitesForHousehold(
  householdId: string,
): Promise<number> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(householdInvites)
      .where(
        and(
          eq(householdInvites.householdId, householdId),
          isNull(householdInvites.acceptedAt),
          isNull(householdInvites.revokedAt),
          gt(householdInvites.expiresAt, new Date()),
        ),
      );
    return row?.count ?? 0;
  });
}

export async function listPendingInvites(
  actorUserId: string,
  householdId: string,
): Promise<HouseholdInviteRow[]> {
  await assertCanManageMembers(actorUserId, householdId);

  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        id: householdInvites.id,
        email: householdInvites.email,
        role: householdInvites.role,
        expiresAt: householdInvites.expiresAt,
        createdAt: householdInvites.createdAt,
        invitedByName: profiles.displayName,
        invitedByEmail: users.email,
      })
      .from(householdInvites)
      .innerJoin(profiles, eq(householdInvites.invitedBy, profiles.id))
      .innerJoin(users, eq(profiles.id, users.id))
      .where(
        and(
          eq(householdInvites.householdId, householdId),
          isNull(householdInvites.acceptedAt),
          isNull(householdInvites.revokedAt),
          gt(householdInvites.expiresAt, new Date()),
        ),
      );

    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      role: normalizeInviteRole(row.role),
      invitedByName: resolveCaptainDisplayName({
        displayName: row.invitedByName,
        email: row.invitedByEmail,
      }),
      expiresAt: row.expiresAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    }));
  });
}

function normalizeInviteRole(role: string): InviteRole {
  if (INVITE_ROLES.includes(role as InviteRole)) {
    return role as InviteRole;
  }
  return "member";
}

/**
 * Per-household seat lock for the current transaction
 * (`pg_advisory_xact_lock`, released on commit / rollback). Serializes invite
 * create and accept for one household so two requests cannot both pass the
 * seat check. Does not lock the households row (renames etc. stay unblocked).
 */
export async function lockHouseholdSeats(
  tx: CaptainDb,
  householdId: string,
): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`household-seats:${householdId}`}))`,
  );
}

/**
 * Seats in use, read inside the locked transaction: members (incl. owner) +
 * pending unexpired invites. `excludeInviteId` = the invite being accepted
 * (it turns into the new member, so it is not counted twice).
 */
async function countHouseholdSeatsInTx(
  tx: CaptainDb,
  householdId: string,
  excludeInviteId?: string,
): Promise<number> {
  const [members] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(householdMembers)
    .where(eq(householdMembers.householdId, householdId));
  const pending = await tx
    .select({
      id: householdInvites.id,
      expiresAt: householdInvites.expiresAt,
      acceptedAt: householdInvites.acceptedAt,
      revokedAt: householdInvites.revokedAt,
    })
    .from(householdInvites)
    .where(
      and(
        eq(householdInvites.householdId, householdId),
        isNull(householdInvites.acceptedAt),
        isNull(householdInvites.revokedAt),
        gt(householdInvites.expiresAt, new Date()),
      ),
    );
  return householdSeatsInUse(
    members?.count ?? 0,
    countSeatHoldingInvites(
      pending.filter((invite) => invite.id !== excludeInviteId),
    ),
  );
}

async function assertInviteAllowed(
  actorUserId: string,
  householdId: string,
  role: InviteRole,
): Promise<void> {
  const actorRole = await assertCanManageMembers(actorUserId, householdId);
  if (!assignableRolesForActor(actorRole).includes(role)) {
    throw new HouseholdMemberError(
      "INVALID_ROLE",
      "You cannot assign that role.",
    );
  }

  if (!isSovereign()) {
    await assertHouseholdFeature(actorUserId, householdId, "household_invites");
  }
  // Seat quota is checked inside the locked insert transaction.
}

async function assertInviteeNotMemberOrPending(
  db: CaptainDb,
  householdId: string,
  email: string,
): Promise<void> {
  const [member] = await db
    .select({ userId: householdMembers.userId })
    .from(householdMembers)
    .innerJoin(users, eq(users.id, householdMembers.userId))
    .where(
      and(
        eq(householdMembers.householdId, householdId),
        eq(users.email, email),
      ),
    )
    .limit(1);
  if (member) {
    throw new HouseholdInviteError(
      "ALREADY_MEMBER",
      "This person is already a member of the household.",
    );
  }

  const [pending] = await db
    .select({ id: householdInvites.id })
    .from(householdInvites)
    .where(
      and(
        eq(householdInvites.householdId, householdId),
        sql`lower(${householdInvites.email}) = ${email}`,
        isNull(householdInvites.acceptedAt),
        isNull(householdInvites.revokedAt),
        gt(householdInvites.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (pending) {
    throw new HouseholdInviteError(
      "DUPLICATE",
      "A pending invite already exists for this email.",
    );
  }
}

export async function createHouseholdInvite(input: {
  actorUserId: string;
  householdId: string;
  email: string;
  role: InviteRole;
}): Promise<{
  inviteId: string;
  /** Returned once on sovereign installs so owners can copy/share without email. */
  inviteUrl?: string;
  emailSent: boolean;
}> {
  const email = normalizeEmail(input.email);
  await assertInviteAllowed(input.actorUserId, input.householdId, input.role);
  const sovereign = isSovereign();
  const canEmail = canSendHouseholdInviteEmail();
  if (!canEmail && !sovereign) {
    throw new HouseholdInviteError(
      "EMAIL_NOT_CONFIGURED",
      "Invites need email, and email isn't set up on this server yet.",
    );
  }

  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const baseUrl =
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    "http://localhost:3003";
  const inviteUrl = buildHouseholdInviteUrl(baseUrl, token);

  const meta = await withServiceDbTransaction(async (db) => {
    await lockHouseholdSeats(db, input.householdId);
    // Under the seat lock so parallel creates for one email cannot both pass.
    await assertInviteeNotMemberOrPending(db, input.householdId, email);
    if (!isSovereign()) {
      // Owner + members + pending (unexpired) invites are seats; the new
      // invite takes one. Counted under the lock, so parallel creates / accepts
      // for this household cannot both pass.
      await assertHouseholdQuota(
        input.actorUserId,
        input.householdId,
        "max_household_members",
        await countHouseholdSeatsInTx(db, input.householdId),
        1,
      );
    }

    const [household] = await db
      .select({ name: households.name })
      .from(households)
      .where(eq(households.id, input.householdId))
      .limit(1);

    const [inviter] = await db
      .select({ displayName: profiles.displayName, email: users.email })
      .from(profiles)
      .innerJoin(users, eq(profiles.id, users.id))
      .where(eq(profiles.id, input.actorUserId))
      .limit(1);

    const [invite] = await db
      .insert(householdInvites)
      .values({
        householdId: input.householdId,
        email,
        role: input.role,
        tokenHash: hashToken(token),
        invitedBy: input.actorUserId,
        expiresAt,
      })
      .returning({ id: householdInvites.id });

    return {
      inviteId: invite.id,
      householdName: household?.name ?? "Household",
      inviterName:
        givenDisplayName(inviter?.displayName) || inviter?.email || "Someone",
    };
  });

  if (!canEmail) {
    logger.info("household.invite.link_only", {
      householdId: input.householdId,
      inviteId: meta.inviteId,
    });
    return { inviteId: meta.inviteId, inviteUrl, emailSent: false };
  }

  try {
    await sendHouseholdInviteEmail({
      email,
      token,
      householdName: meta.householdName,
      inviterName: meta.inviterName,
      role: input.role,
      actorUserId: input.actorUserId,
      householdId: input.householdId,
    });
  } catch (error) {
    // Nobody received the link, so the invite must not hold a seat or block
    // inviting this address again.
    const revoked = await revokeUnsentInvite(meta.inviteId, input.householdId);
    logger.warn("household.invite.unsent", {
      householdId: input.householdId,
      inviteId: meta.inviteId,
      revoked,
      message: error instanceof Error ? error.message : String(error),
    });
    throw new HouseholdInviteError(
      "EMAIL_SEND_FAILED",
      revoked
        ? "The invite email could not be sent, so no invite was saved. Try again in a moment."
        : "The invite email could not be sent. Revoke the pending invite in Settings → Household, then try again.",
    );
  }

  return {
    inviteId: meta.inviteId,
    ...(sovereign ? { inviteUrl } : {}),
    emailSent: true,
  };
}

/** True when the unsent invite no longer blocks a new one. */
async function revokeUnsentInvite(
  inviteId: string,
  householdId: string,
): Promise<boolean> {
  try {
    await withServiceDb(async (db) => {
      await db
        .update(householdInvites)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(householdInvites.id, inviteId),
            eq(householdInvites.householdId, householdId),
            isNull(householdInvites.acceptedAt),
          ),
        );
    });
    return true;
  } catch (error) {
    // The owner can still revoke it by hand in Settings → Household.
    logger.error("household.invite.unsent_revoke_failed", {
      householdId,
      inviteId,
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export async function revokeHouseholdInvite(
  actorUserId: string,
  householdId: string,
  inviteId: string,
): Promise<void> {
  await assertCanManageMembers(actorUserId, householdId);

  await withUserDb(actorUserId, async (db) => {
    await db
      .update(householdInvites)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(householdInvites.id, inviteId),
          eq(householdInvites.householdId, householdId),
          isNull(householdInvites.acceptedAt),
          isNull(householdInvites.revokedAt),
        ),
      );
  });
}

export type InvitePreview = {
  householdName: string;
  role: InviteRole;
  email: string;
  inviterName: string;
  expiresAt: string;
  expired: boolean;
};

export async function getInvitePreviewByToken(
  token: string,
): Promise<InvitePreview | null> {
  const hashed = hashToken(token);

  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        email: householdInvites.email,
        role: householdInvites.role,
        expiresAt: householdInvites.expiresAt,
        householdName: households.name,
        inviterName: profiles.displayName,
        inviterEmail: users.email,
      })
      .from(householdInvites)
      .innerJoin(households, eq(householdInvites.householdId, households.id))
      .innerJoin(profiles, eq(householdInvites.invitedBy, profiles.id))
      .innerJoin(users, eq(profiles.id, users.id))
      .where(
        and(
          eq(householdInvites.tokenHash, hashed),
          isNull(householdInvites.acceptedAt),
          isNull(householdInvites.revokedAt),
        ),
      )
      .limit(1);

    if (!row) return null;

    const expired = row.expiresAt <= new Date();

    return {
      householdName: row.householdName,
      role: normalizeInviteRole(row.role),
      email: row.email,
      inviterName: givenDisplayName(row.inviterName) || row.inviterEmail,
      expiresAt: row.expiresAt.toISOString(),
      expired,
    };
  });
}

/**
 * True when a live (unaccepted, unrevoked, unexpired) household invite exists
 * for this email address (and optional specific token). Used during signup
 * bootstrap so invited joiners do not burn their personal 34-day Solo trial.
 */
export async function hasLivePendingHouseholdInviteForEmail(
  email: string | null | undefined,
  token?: string | null,
): Promise<boolean> {
  const normalized = email ? normalizeEmail(email) : "";
  if (!normalized) return false;
  const trimmedToken = token?.trim() ?? "";
  return withServiceDb(async (db) => {
    const conditions = [
      sql`lower(${householdInvites.email}) = ${normalized}`,
      isNull(householdInvites.acceptedAt),
      isNull(householdInvites.revokedAt),
      gt(householdInvites.expiresAt, new Date()),
    ];
    if (trimmedToken) {
      conditions.push(eq(householdInvites.tokenHash, hashToken(trimmedToken)));
    }
    const [row] = await db
      .select({ id: householdInvites.id })
      .from(householdInvites)
      .where(and(...conditions))
      .limit(1);
    return Boolean(row);
  });
}

/**
 * True when an authenticated user is already a member of the household for an
 * accepted, non-revoked invite addressed to their email. Allows returning tabs
 * on `/invite?token=...` to redirect smoothly instead of showing "not found".
 */
export async function isInviteAlreadyAcceptedByUser(
  token: string,
  userId: string,
): Promise<boolean> {
  const hashed = hashToken(token);
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ id: householdInvites.id })
      .from(householdInvites)
      .innerJoin(
        users,
        and(
          eq(users.id, userId),
          sql`lower(${users.email}) = lower(${householdInvites.email})`,
        ),
      )
      .innerJoin(
        householdMembers,
        and(
          eq(householdMembers.householdId, householdInvites.householdId),
          eq(householdMembers.userId, userId),
        ),
      )
      .where(
        and(
          eq(householdInvites.tokenHash, hashed),
          isNull(householdInvites.revokedAt),
        ),
      )
      .limit(1);
    return Boolean(row);
  });
}

async function markInviteeOnboardingComplete(userId: string): Promise<void> {
  try {
    await withServiceDb(async (db) => {
      await db.execute(sql`
        WITH updated_profile AS (
          UPDATE profiles
          SET onboarding_completed_at = COALESCE(onboarding_completed_at, NOW())
          WHERE id = ${userId}::uuid
        )
        INSERT INTO user_settings (user_id, setup_dismissed_at)
        VALUES (${userId}::uuid, NOW())
        ON CONFLICT (user_id) DO UPDATE
        SET setup_dismissed_at = COALESCE(user_settings.setup_dismissed_at, NOW())
      `);
    });
  } catch {
    // Non-fatal in unit mocks or transient DB blips; membership already committed.
  }
}

export async function acceptHouseholdInvite(input: {
  userId: string;
  userEmail: string;
  token: string;
}): Promise<{ householdId: string; householdName: string }> {
  const hashed = hashToken(input.token);
  const normalizedEmail = normalizeEmail(input.userEmail);

  const invite = await withServiceDb(async (db) => {
    const [row] = await db
      .select()
      .from(householdInvites)
      .where(
        and(
          eq(householdInvites.tokenHash, hashed),
          isNull(householdInvites.revokedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  });

  if (!invite) {
    throw new HouseholdInviteError(
      "INVALID",
      "Invite is invalid, expired, or already used.",
    );
  }

  const emailMatches = normalizeEmail(invite.email) === normalizedEmail;
  const expired = Boolean(invite.expiresAt && invite.expiresAt <= new Date());

  // Check invite liveness before surfacing EMAIL_MISMATCH so wrong-email
  // callers cannot probe expired or already-accepted invites.
  if (invite.acceptedAt != null) {
    if (emailMatches) {
      const existing = await getActorHouseholdRoleForUser(
        input.userId,
        invite.householdId,
      );
      if (existing) {
        const householdName = await withServiceDb(async (db) => {
          const [row] = await db
            .select({ name: households.name })
            .from(households)
            .where(eq(households.id, invite.householdId))
            .limit(1);
          return row?.name ?? "Household";
        });
        await markInviteeOnboardingComplete(input.userId);
        return { householdId: invite.householdId, householdName };
      }
    }
    throw new HouseholdInviteError(
      "INVALID",
      "Invite is invalid, expired, or already used.",
    );
  }

  if (expired) {
    throw new HouseholdInviteError(
      "INVALID",
      "Invite is invalid, expired, or already used.",
    );
  }

  if (!emailMatches) {
    throw new HouseholdInviteError(
      "EMAIL_MISMATCH",
      "Sign in with the email address that received this invite.",
    );
  }

  const existing = await getActorHouseholdRoleForUser(
    input.userId,
    invite.householdId,
  );
  if (existing) {
    // Idempotent repeat accept (e.g. cross-device return after another tab or
    // browser already accepted this invite): never error or duplicate membership.
    const householdName = await withServiceDb(async (db) => {
      const [row] = await db
        .select({ name: households.name })
        .from(households)
        .where(eq(households.id, invite.householdId))
        .limit(1);
      return row?.name ?? "Household";
    });
    await markInviteeOnboardingComplete(input.userId);
    return { householdId: invite.householdId, householdName };
  }

  const householdName = await withServiceDbTransaction(async (db) => {
    await lockHouseholdSeats(db, invite.householdId);
    const findAlreadyMemberName = async (): Promise<string | null> => {
      const [member] = await db
        .select({ role: householdMembers.role })
        .from(householdMembers)
        .where(
          and(
            eq(householdMembers.householdId, invite.householdId),
            eq(householdMembers.userId, input.userId),
          ),
        )
        .limit(1);
      if (!member) return null;
      const [household] = await db
        .select({ name: households.name })
        .from(households)
        .where(eq(households.id, invite.householdId))
        .limit(1);
      return household?.name ?? "Household";
    };

    if (!isSovereign()) {
      // Under the lock: members + other pending invites; accepting turns this
      // invite into one member (inclusive limit).
      try {
        await assertHouseholdQuota(
          invite.invitedBy,
          invite.householdId,
          "max_household_members",
          await countHouseholdSeatsInTx(db, invite.householdId, invite.id),
          1,
        );
      } catch (error) {
        if (error instanceof EntitlementError) {
          const alreadyMemberName = await findAlreadyMemberName();
          if (alreadyMemberName) return alreadyMemberName;
        }
        throw error;
      }
    }

    // Claim the invite only while still pending: a concurrent accept by the
    // same user returns idempotently; any other 0-row claim is rejected.
    const claimed = await db
      .update(householdInvites)
      .set({ acceptedAt: new Date() })
      .where(
        and(
          eq(householdInvites.id, invite.id),
          isNull(householdInvites.acceptedAt),
          isNull(householdInvites.revokedAt),
          gt(householdInvites.expiresAt, new Date()),
        ),
      )
      .returning({ id: householdInvites.id });
    if (claimed.length === 0) {
      const alreadyMemberName = await findAlreadyMemberName();
      if (alreadyMemberName) return alreadyMemberName;
      throw new HouseholdInviteError(
        "INVALID",
        "Invite is invalid, expired, or already used.",
      );
    }

    const [household] = await db
      .select({ name: households.name })
      .from(households)
      .where(eq(households.id, invite.householdId))
      .limit(1);

    await db.insert(householdMembers).values({
      householdId: invite.householdId,
      userId: input.userId,
      role: normalizeInviteRole(invite.role),
    });

    return household?.name ?? "Household";
  });

  await markInviteeOnboardingComplete(input.userId);

  return { householdId: invite.householdId, householdName };
}

async function getActorHouseholdRoleForUser(
  userId: string,
  householdId: string,
): Promise<string | null> {
  const [membership] = await withServiceDb(async (db) =>
    db
      .select({ role: householdMembers.role })
      .from(householdMembers)
      .where(
        and(
          eq(householdMembers.householdId, householdId),
          eq(householdMembers.userId, userId),
        ),
      )
      .limit(1),
  );
  return membership?.role ?? null;
}

export function mapHouseholdServiceError(error: unknown): {
  status: number;
  message: string;
  /** Machine code for the client, set on errors the UI words itself. */
  code?: string;
} {
  if (error instanceof HouseholdAccessError) {
    return {
      status: error.code === "NOT_FOUND" ? 404 : 403,
      message: error.message,
    };
  }
  if (error instanceof HouseholdInviteError) {
    if (error.code === "EMAIL_NOT_CONFIGURED") {
      return {
        status: 503,
        message: error.message,
        code: "INVITE_EMAIL_NOT_CONFIGURED",
      };
    }
    if (error.code === "EMAIL_SEND_FAILED") {
      return {
        status: 502,
        message: error.message,
        code: "INVITE_EMAIL_FAILED",
      };
    }
    const status =
      error.code === "EMAIL_MISMATCH" || error.code === "ALREADY_MEMBER"
        ? 409
        : error.code === "DUPLICATE"
          ? 409
          : 400;
    return { status, message: error.message };
  }
  if (error instanceof EntitlementError) {
    return { status: entitlementHttpStatus(error), message: error.message };
  }
  if (error instanceof HouseholdMemberError) {
    return {
      status: error.code === "INVALID_ROLE" ? 400 : 403,
      message: error.message,
    };
  }
  return { status: 500, message: "Request failed." };
}
