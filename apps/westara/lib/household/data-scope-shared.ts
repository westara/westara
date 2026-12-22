/** Client-safe household data scope types (Phase 1b collaboration). */

import type { HouseholdRole } from "@/lib/household/roles-shared";

export type HouseholdDataScope = {
  actorUserId: string;
  /** Actor id — never remapped to the household owner. */
  dataUserId: string;
  householdId: string | null;
  role: HouseholdRole;
  isReadOnly: boolean;
  isInvitedMember: boolean;
};
