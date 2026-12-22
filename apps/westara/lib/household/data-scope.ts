import "server-only";

import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import type { HouseholdDataScope } from "@/lib/household/data-scope-shared";

export type { HouseholdDataScope } from "@/lib/household/data-scope-shared";

/**
 * @deprecated Use {@link resolveHouseholdLedgerScope}. Kept as a no-remap
 * actor-id helper for leftover callers — never `dataUserId = ownerId`.
 */
export async function resolveHouseholdDataScope(
  actorUserId: string,
): Promise<HouseholdDataScope> {
  const household = await getHouseholdForDataScope(actorUserId);
  if (!household || household.role === "owner") {
    return {
      actorUserId,
      dataUserId: actorUserId,
      householdId: household?.id ?? null,
      role: "owner",
      isReadOnly: false,
      isInvitedMember: false,
    };
  }

  return {
    actorUserId,
    dataUserId: actorUserId,
    householdId: household.id,
    role: household.role,
    isReadOnly: household.role === "viewer",
    isInvitedMember: true,
  };
}

export async function resolveHouseholdDataUserId(
  actorUserId: string,
): Promise<string> {
  const scope = await resolveHouseholdDataScope(actorUserId);
  return scope.dataUserId;
}
