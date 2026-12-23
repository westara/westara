import "server-only";

import { eq } from "drizzle-orm";
import { resolveCaptainDisplayName } from "@/lib/captain/profile/user-display";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { households, profiles } from "@/lib/db/schema";
import { isSovereign } from "@/lib/deployment/mode";
import { userHasFeature } from "@/lib/entitlements/access";
import {
  getQuotaLimit,
  isUnlimitedQuota,
} from "@/lib/entitlements/catalog-shared";
import {
  getHouseholdForDataScope,
  type PrimaryHousehold,
} from "@/lib/entitlements/household";
import { getEntitlementsForHousehold } from "@/lib/entitlements/resolve";
import type { HouseholdOverview } from "@/lib/household/household-shared";
import { listPendingInvites } from "@/lib/household/invites";
import { countHouseholdMembers } from "@/lib/household/members";
import {
  canManageInvites,
  canManageMembers,
} from "@/lib/household/roles-shared";

export async function getHouseholdOverview(
  userId: string,
): Promise<HouseholdOverview | null> {
  const household = await getHouseholdForDataScope(userId);
  if (!household) return null;

  const [details, memberCount, entitlements, invitesAllowed] =
    await Promise.all([
      loadHouseholdDetails(household),
      countHouseholdMembers(household.id),
      getEntitlementsForHousehold(household.id, userId),
      userHasFeature(userId, "household_invites"),
    ]);

  const pendingInviteCount =
    canManageMembers(household.role) && (isSovereign() || invitesAllowed)
      ? (await listPendingInvites(userId, household.id)).length
      : 0;

  const memberQuota = getQuotaLimit(entitlements, "max_household_members");
  const canInvite =
    canManageInvites(household.role) &&
    (isSovereign() || invitesAllowed) &&
    (isSovereign() ||
      isUnlimitedQuota(memberQuota) ||
      memberCount + pendingInviteCount < memberQuota);

  return {
    id: household.id,
    name: household.name,
    ownerId: household.ownerId,
    actorUserId: userId,
    ownerName: details.ownerName,
    createdAt: details.createdAt,
    memberCount,
    pendingInviteCount,
    actorRole: household.role,
    entitlements,
    canManageMembers: canManageMembers(household.role),
    canInvite,
    memberQuota,
    isSovereign: isSovereign(),
  };
}

async function loadHouseholdDetails(household: PrimaryHousehold): Promise<{
  ownerName: string;
  createdAt: string;
}> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        createdAt: households.createdAt,
        ownerName: profiles.displayName,
        ownerEmail: users.email,
      })
      .from(households)
      .innerJoin(profiles, eq(households.ownerId, profiles.id))
      .innerJoin(users, eq(profiles.id, users.id))
      .where(eq(households.id, household.id))
      .limit(1);

    return {
      ownerName: row
        ? resolveCaptainDisplayName({
            displayName: row.ownerName,
            email: row.ownerEmail,
          })
        : "Someone",
      createdAt: row?.createdAt.toISOString() ?? new Date().toISOString(),
    };
  });
}

export async function updateHouseholdName(
  userId: string,
  householdId: string,
  name: string,
): Promise<void> {
  const household = await getHouseholdForDataScope(userId);
  if (!household || household.id !== householdId) {
    throw new Error("NOT_FOUND");
  }
  if (household.role !== "owner" && household.role !== "admin") {
    throw new Error("FORBIDDEN");
  }

  const trimmed = name.trim();
  if (!trimmed) throw new Error("INVALID_NAME");

  await withServiceDb(async (db) => {
    await db
      .update(households)
      .set({ name: trimmed })
      .where(eq(households.id, householdId));
  });
}
