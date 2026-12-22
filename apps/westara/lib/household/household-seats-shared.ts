/**
 * Client-safe household seat math. `max_household_members` is inclusive and
 * counts every seat: the owner (has a householdMembers row), other members,
 * and pending unexpired invites.
 */

import { canConsumeQuota } from "@/lib/entitlements/catalog-shared";

/** An invite holds a seat only while pending: not accepted, not revoked, unexpired. */
export function inviteHoldsSeat(
  invite: {
    expiresAt: Date | string;
    acceptedAt?: Date | string | null;
    revokedAt?: Date | string | null;
  },
  now: Date = new Date(),
): boolean {
  if (invite.acceptedAt || invite.revokedAt) return false;
  const expiresAt =
    typeof invite.expiresAt === "string"
      ? new Date(invite.expiresAt)
      : invite.expiresAt;
  return expiresAt.getTime() > now.getTime();
}

/** Pending invites that count as seats (expired / accepted / revoked do not). */
export function countSeatHoldingInvites(
  invites: readonly Parameters<typeof inviteHoldsSeat>[0][],
  now: Date = new Date(),
): number {
  return invites.filter((invite) => inviteHoldsSeat(invite, now)).length;
}

/** Seats taken before a new invite: members (incl. owner) + pending invites. */
export function householdSeatsInUse(
  memberCount: number,
  pendingInviteCount: number,
): number {
  return memberCount + pendingInviteCount;
}

/** One more invite fits while seats in use + 1 <= limit. */
export function canInviteHouseholdSeat(
  limit: number,
  memberCount: number,
  pendingInviteCount: number,
): boolean {
  return canConsumeQuota(
    limit,
    householdSeatsInUse(memberCount, pendingInviteCount),
    1,
  );
}

/** Accepting converts the invite into a member: members + 1 <= limit. */
export function canAcceptHouseholdInvite(
  limit: number,
  memberCount: number,
): boolean {
  return canConsumeQuota(limit, memberCount, 1);
}

/** Downgrade guard: current members must fit the target plan (members <= limit). */
export function householdMembersFitLimit(
  memberCount: number,
  limit: number,
): boolean {
  return canConsumeQuota(limit, memberCount, 0);
}
