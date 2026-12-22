/** Client-safe household role helpers. */

export const HOUSEHOLD_ROLES = ["owner", "admin", "member", "viewer"] as const;

export type HouseholdRole = (typeof HOUSEHOLD_ROLES)[number];

const ROLE_RANK: Record<HouseholdRole, number> = {
  owner: 4,
  admin: 3,
  member: 2,
  viewer: 1,
};

export const ROLE_LABELS: Record<HouseholdRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};

export const ROLE_DESCRIPTIONS: Record<HouseholdRole, string> = {
  owner: "Billing, invites, roles, and ending sharing. Full household access.",
  admin:
    "Manage members and invites — not other admins or the owner. Cannot change the tarif or end sharing.",
  member:
    "Write your own accounts, actuals, and Activity. Cannot manage people or billing.",
  viewer: "Look only — edits return an error.",
};

export const INVITE_ROLES = ["admin", "member", "viewer"] as const;

export type InviteRole = (typeof INVITE_ROLES)[number];

/**
 * Stored member/invite role → effective role. Never yields `owner`: ownership
 * comes only from `households.owner_id`, not from a membership row.
 */
export function normalizeHouseholdRole(role: string): HouseholdRole {
  if (role === "admin" || role === "member") {
    return role;
  }
  return "viewer";
}

export function roleRank(role: HouseholdRole): number {
  return ROLE_RANK[role];
}

export function hasMinRole(
  actorRole: HouseholdRole,
  minRole: HouseholdRole,
): boolean {
  return roleRank(actorRole) >= roleRank(minRole);
}

export function canManageMembers(role: HouseholdRole): boolean {
  return hasMinRole(role, "admin");
}

export function canManageInvites(role: HouseholdRole): boolean {
  return hasMinRole(role, "admin");
}

/** Roles an actor may assign (never includes owner — use transfer). */
export function assignableRolesForActor(
  actorRole: HouseholdRole,
): readonly InviteRole[] {
  if (actorRole === "owner") return INVITE_ROLES;
  if (actorRole === "admin") return ["member", "viewer"] as const;
  return [];
}

export function canActorChangeMemberRole(input: {
  actorRole: HouseholdRole;
  actorUserId: string;
  targetUserId: string;
  targetRole: HouseholdRole;
  targetIsOwner: boolean;
}): boolean {
  if (input.targetIsOwner) return false;
  if (input.actorUserId === input.targetUserId) return false;
  if (!canManageMembers(input.actorRole)) return false;
  if (input.actorRole === "admin" && input.targetRole === "admin") {
    return false;
  }
  return true;
}

export function canActorRemoveMember(input: {
  actorRole: HouseholdRole;
  actorUserId: string;
  targetUserId: string;
  targetRole: HouseholdRole;
  targetIsOwner: boolean;
}): boolean {
  if (input.targetIsOwner) return false;
  if (input.actorUserId === input.targetUserId) return false;
  if (!canManageMembers(input.actorRole)) return false;
  if (input.actorRole === "admin" && input.targetRole === "admin") {
    return false;
  }
  return true;
}

export function canLeaveHousehold(
  role: HouseholdRole,
  isOwner: boolean,
): boolean {
  return !isOwner && role !== "owner";
}

/** Owner may end sharing when there are other seats or open invites. */
export function canEndHouseholdSharing(input: {
  actorRole: HouseholdRole;
  memberCount: number;
  pendingInviteCount: number;
}): boolean {
  if (input.actorRole !== "owner") return false;
  return input.memberCount > 1 || input.pendingInviteCount > 0;
}
