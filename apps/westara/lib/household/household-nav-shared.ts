/** Client-safe: when to show Haushalt settings (collaboration, not billing). */

import type { HouseholdRole } from "@/lib/household/roles-shared";

export type HouseholdSettingsVisibilityInput = {
  isSovereign: boolean;
  /** Entitlement: Family (or sovereign) multi-seat invites. */
  householdInvites: boolean;
  memberCount: number;
  pendingInviteCount: number;
  actorRole: HouseholdRole;
};

/**
 * Show Haushalt when the captain is in a multi-person / invite-capable context.
 * Pure Solo/Free owners manage tarif under /settings/billing instead.
 */
export function shouldShowHouseholdSettings(
  input: HouseholdSettingsVisibilityInput,
): boolean {
  if (input.actorRole !== "owner") return true;
  if (input.memberCount > 1) return true;
  if (input.pendingInviteCount > 0) return true;
  if (input.householdInvites) return true;
  // Sovereign with invites always on — still show for solo so they can name/invite
  if (input.isSovereign) return true;
  return false;
}

export type HouseholdCollaborationPanelsInput = {
  isSovereign: boolean;
  /** Entitlement: Family multi-seat invites. */
  householdInvites: boolean;
};

/**
 * Members table + role legend only on Family / sovereign.
 * Solo/Free keep name + plan whisper (soloCollabHint) and Einladungen upgrade path.
 */
export function shouldShowHouseholdCollaborationPanels(
  input: HouseholdCollaborationPanelsInput,
): boolean {
  return input.isSovereign || input.householdInvites;
}
