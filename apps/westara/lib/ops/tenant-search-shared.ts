import type { EmailNotesOpsDisplayState } from "@/lib/captain/comms/email-notes-consent-shared";
import type { HouseholdAiAutoState } from "@/lib/ops/household-ai-auto-shared";
import type { OpsArchivedTenantSummary } from "@/lib/ops/tenant-billing-archive-shared";
import type { OpsTenantSupportContext } from "@/lib/ops/tenant-support-context-shared";

/** Client-safe tenant search result shapes — no financial fields. */

export type OpsTenantDetailTab = "overview" | "support" | "billing";

export function parseOpsTenantDetailTab(
  value: string | null,
): OpsTenantDetailTab {
  if (value === "support" || value === "billing") return value;
  return "overview";
}

/**
 * Household page. Overview omits `?tab=`.
 * Old `/ops/search?householdId=` links redirect here.
 */
export function buildOpsTenantDetailPath(
  householdId: string,
  tab: OpsTenantDetailTab = "overview",
): string {
  const path = `/ops/search/${encodeURIComponent(householdId)}`;
  if (tab === "overview") return path;
  return `${path}?tab=${encodeURIComponent(tab)}`;
}

/** Deep-link tenant search with the Support tab open. */
export function buildOpsTenantSupportPath(householdId: string): string {
  return buildOpsTenantDetailPath(householdId, "support");
}

export type OpsTenantSummary = {
  householdId: string;
  householdName: string;
  ownerUserId: string;
  ownerEmail: string;
  planId: string;
  billingMode: string;
  subscriptionStatus: string | null;
  /** Last successful rail: stripe | btcpay | null. */
  paymentMethod: string | null;
  currentPeriodEnd: string | null;
  btcpayInvoiceId: string | null;
  /** Deep link into platform BTCPay when base URL + invoice id known. */
  btcpayInvoiceUrl: string | null;
  stripeCustomerId: string | null;
  stripeCustomerUrl: string | null;
  stripeSubscriptionId: string | null;
  stripeSubscriptionUrl: string | null;
  stripePrimaryUrl: string | null;
  stripePrimaryLabel: string | null;
  onboardingCompleted: boolean;
  onboardingCompletedAt: string | null;
  memberCount: number;
  pendingInviteCount: number;
  lastActivityAt: string | null;
  householdCreatedAt: string;
  /** Owner notes opt-in — same buckets as Ops notes-stats. */
  ownerNotesOptIn: EmailNotesOpsDisplayState;
};

export type OpsTenantDetail = OpsTenantSummary & {
  supportContext: OpsTenantSupportContext;
  aiAuto: HouseholdAiAutoState;
};

/** Captain account with no owned household — eligible for clean-slate wipe. */
export type OpsOrphanOwnerSummary = {
  userId: string;
  email: string;
  name: string | null;
  lastSeenAt: string | null;
};

export type OpsTenantSearchResult = {
  query: string;
  households: OpsTenantSummary[];
  archivedHouseholds: OpsArchivedTenantSummary[];
  orphanOwners: OpsOrphanOwnerSummary[];
};
