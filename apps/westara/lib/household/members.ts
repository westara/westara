import "server-only";

import { eq, sql } from "drizzle-orm";
import { resolveCaptainDisplayName } from "@/lib/captain/profile/user-display";

import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { householdMembers, households, profiles } from "@/lib/db/schema";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { assertHouseholdMember } from "@/lib/household/access";
import {
  type HouseholdMemberRow,
  householdGivenName,
} from "@/lib/household/household-shared";
import {
  type HouseholdRole,
  normalizeHouseholdRole,
} from "@/lib/household/roles-shared";

export async function listHouseholdMemberUserIds(
  householdId: string,
): Promise<string[]> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select({ userId: householdMembers.userId })
      .from(householdMembers)
      .where(eq(householdMembers.householdId, householdId));
    return rows.map((row) => row.userId);
  });
}

export async function countHouseholdMembers(
  householdId: string,
): Promise<number> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(householdMembers)
      .where(eq(householdMembers.householdId, householdId));
    return row?.count ?? 0;
  });
}

export async function listHouseholdMembers(
  actorUserId: string,
  householdId: string,
): Promise<HouseholdMemberRow[]> {
  await assertHouseholdMember(actorUserId, householdId);

  return withServiceDb(async (db) => {
    const [household] = await db
      .select({ ownerId: households.ownerId })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1);

    if (!household) return [];

    const rows = await db
      .select({
        userId: householdMembers.userId,
        role: householdMembers.role,
        joinedAt: householdMembers.joinedAt,
        email: users.email,
        displayName: profiles.displayName,
      })
      .from(householdMembers)
      .innerJoin(profiles, eq(householdMembers.userId, profiles.id))
      .innerJoin(users, eq(profiles.id, users.id))
      .where(eq(householdMembers.householdId, householdId));

    return rows
      .map((row) => {
        const role = normalizeHouseholdRole(row.role);
        const isOwner = row.userId === household.ownerId;
        const effectiveRole: HouseholdRole = isOwner ? "owner" : role;

        return {
          userId: row.userId,
          email: row.email,
          displayName: resolveCaptainDisplayName(row),
          role: effectiveRole,
          isOwner,
          joinedAt: row.joinedAt.toISOString(),
        };
      })
      .sort((a, b) => {
        const rank = (r: HouseholdRole) =>
          r === "owner" ? 0 : r === "admin" ? 1 : r === "member" ? 2 : 3;
        const diff = rank(a.role) - rank(b.role);
        if (diff !== 0) return diff;
        return a.displayName.localeCompare(b.displayName);
      });
  });
}

/** First names for All plan lines. Empty when the actor is solo. */
export async function loadHouseholdPersonGivenNames(
  actorUserId: string,
): Promise<Record<string, string>> {
  const household = await getHouseholdForDataScope(actorUserId);
  if (!household) return {};
  const members = await listHouseholdMembers(actorUserId, household.id);
  if (members.length <= 1) return {};
  return Object.fromEntries(
    members.map((row) => [row.userId, householdGivenName(row.displayName)]),
  );
}
