import "server-only";

import { and, eq } from "drizzle-orm";

import { withServiceDb } from "@/lib/db";
import { householdMembers, households } from "@/lib/db/schema";
import {
  canManageMembers,
  type HouseholdRole,
  hasMinRole,
  normalizeHouseholdRole,
} from "@/lib/household/roles-shared";

export class HouseholdAccessError extends Error {
  readonly code: "NOT_FOUND" | "FORBIDDEN";

  constructor(code: HouseholdAccessError["code"], message: string) {
    super(message);
    this.name = "HouseholdAccessError";
    this.code = code;
  }
}

export async function getActorHouseholdRole(
  userId: string,
  householdId: string,
): Promise<HouseholdRole | null> {
  return withServiceDb(async (db) => {
    const [household] = await db
      .select({ ownerId: households.ownerId })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1);

    if (!household) return null;
    if (household.ownerId === userId) return "owner";

    const [membership] = await db
      .select({ role: householdMembers.role })
      .from(householdMembers)
      .where(
        and(
          eq(householdMembers.householdId, householdId),
          eq(householdMembers.userId, userId),
        ),
      )
      .limit(1);

    if (!membership) return null;
    return normalizeHouseholdRole(membership.role);
  });
}

export async function assertHouseholdMember(
  userId: string,
  householdId: string,
): Promise<HouseholdRole> {
  const role = await getActorHouseholdRole(userId, householdId);
  if (!role) {
    throw new HouseholdAccessError(
      "NOT_FOUND",
      "Household not found or access denied.",
    );
  }
  return role;
}

export async function assertHouseholdMinRole(
  userId: string,
  householdId: string,
  minRole: HouseholdRole,
): Promise<HouseholdRole> {
  const role = await assertHouseholdMember(userId, householdId);
  if (!hasMinRole(role, minRole)) {
    throw new HouseholdAccessError(
      "FORBIDDEN",
      "You do not have permission for this action.",
    );
  }
  return role;
}

export async function assertCanManageMembers(
  userId: string,
  householdId: string,
): Promise<HouseholdRole> {
  const role = await assertHouseholdMember(userId, householdId);
  if (!canManageMembers(role)) {
    throw new HouseholdAccessError(
      "FORBIDDEN",
      "Only owners and admins can manage members.",
    );
  }
  return role;
}
