import "server-only";

import { householdGivenName } from "@/lib/household/household-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { listHouseholdMembers } from "@/lib/household/members";

export async function resolveSnapshotPersonScopeLabel(
  filter: HouseholdPersonFilter,
  meLabel: string,
  actorUserId: string,
  householdId: string | null,
): Promise<string | null> {
  if (filter.kind === "me") return meLabel;
  if (filter.kind !== "person" || !householdId) return null;
  try {
    const members = await listHouseholdMembers(actorUserId, householdId);
    const row = members.find((member) => member.userId === filter.userId);
    if (!row) return null;
    return householdGivenName(row.displayName);
  } catch {
    return null;
  }
}
