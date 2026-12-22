/** Client-safe household admin types. */

import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import type { HouseholdRole, InviteRole } from "@/lib/household/roles-shared";

export type HouseholdMemberRow = {
  userId: string;
  email: string;
  displayName: string;
  role: HouseholdRole;
  isOwner: boolean;
  joinedAt: string;
};

/** First given name for Me / All labels — quiet, not a full legal name. */
export function householdGivenName(displayName: string): string {
  const trimmed = displayName.trim();
  if (!trimmed) return displayName;
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

export type HouseholdInviteRow = {
  id: string;
  email: string;
  role: InviteRole;
  invitedByName: string;
  expiresAt: string;
  createdAt: string;
};

export type HouseholdOverview = {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  createdAt: string;
  memberCount: number;
  pendingInviteCount: number;
  actorRole: HouseholdRole;
  actorUserId?: string;
  entitlements: EntitlementSnapshot;
  canManageMembers: boolean;
  canInvite: boolean;
  memberQuota: number;
  isSovereign: boolean;
};

export type HouseholdUsageMetric = {
  key: string;
  label: string;
  used: number;
  limit: number;
  /** AI metric: "household" = Family shared pool, "user" = per person. */
  scope?: "household" | "user";
  /** AI metric: ISO reset instant (1st of next month, 00:00 UTC). */
  resetsAt?: string;
};

export type HouseholdUsagePanel = {
  metrics: HouseholdUsageMetric[];
  stripeConfigured: boolean;
  subscriptionStatus: string | null;
  planId: string;
  planLabel: string;
  isComped: boolean;
  compedUntil: string | null;
  compedUntilLabel: string | null;
  compedNote: string | null;
};
