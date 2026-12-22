/** Client-safe household chrome (welcome + role whisper). */

import type { HouseholdRole } from "@/lib/household/roles-shared";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type HouseholdChromeSnapshot = {
  householdId: string;
  householdName: string;
  actorRole: HouseholdRole;
  isInvitedMember: boolean;
  memberCount: number;
  showWelcome: boolean;
  showRoleWhisper: boolean;
};

export function normalizeHouseholdWelcomeDismissed(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!UUID_RE.test(id)) continue;
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(id);
  }
  return out;
}

export function hasDismissedHouseholdWelcome(
  dismissedIds: readonly string[],
  householdId: string,
): boolean {
  const needle = householdId.trim().toLowerCase();
  if (!needle) return false;
  return dismissedIds.some((id) => id.trim().toLowerCase() === needle);
}

export function appendHouseholdWelcomeDismissed(
  dismissedIds: readonly string[],
  householdId: string,
): string[] {
  const next = normalizeHouseholdWelcomeDismissed([...dismissedIds]);
  if (!UUID_RE.test(householdId.trim())) return next;
  if (hasDismissedHouseholdWelcome(next, householdId)) return next;
  next.push(householdId.trim());
  return next;
}

export function shouldShowHouseholdWelcome(input: {
  isInvitedMember: boolean;
  householdId: string | null;
  dismissedIds: readonly string[];
}): boolean {
  if (!input.isInvitedMember) return false;
  if (!input.householdId) return false;
  return !hasDismissedHouseholdWelcome(input.dismissedIds, input.householdId);
}

/**
 * Shell stays mounted, so a one-time useState(showWelcome) misses a later true.
 * Local close is per household id so a second household can still open.
 */
export function householdWelcomeDialogOpen(input: {
  showWelcome: boolean;
  householdId: string;
  closedHouseholdId: string | null;
}): boolean {
  if (!input.showWelcome) return false;
  const closed = input.closedHouseholdId?.trim().toLowerCase() ?? "";
  if (!closed) return true;
  return closed !== input.householdId.trim().toLowerCase();
}

/** Invitees always; owners only when the household is actually shared. */
export function shouldShowHouseholdRoleWhisper(input: {
  isInvitedMember: boolean;
  isOwner: boolean;
  memberCount: number;
}): boolean {
  if (input.isInvitedMember) return true;
  return input.isOwner && input.memberCount > 1;
}

export function buildHouseholdChromeSnapshot(input: {
  householdId: string;
  householdName: string;
  actorRole: HouseholdRole;
  ownerId: string;
  actorUserId: string;
  memberCount: number;
  dismissedIds: readonly string[];
}): HouseholdChromeSnapshot {
  const isInvitedMember = input.ownerId !== input.actorUserId;
  const isOwner = input.actorRole === "owner" && !isInvitedMember;
  return {
    householdId: input.householdId,
    householdName: input.householdName,
    actorRole: input.actorRole,
    isInvitedMember,
    memberCount: input.memberCount,
    showWelcome: shouldShowHouseholdWelcome({
      isInvitedMember,
      householdId: input.householdId,
      dismissedIds: input.dismissedIds,
    }),
    showRoleWhisper: shouldShowHouseholdRoleWhisper({
      isInvitedMember,
      isOwner,
      memberCount: input.memberCount,
    }),
  };
}
