/** Client-safe archived tenant billing shapes — metadata only. */

import { OPS_STAFF_LOCALE } from "@/lib/ops/ops-time-shared";

export type OpsArchivedTenantSummary = {
  archiveId: string;
  householdId: string;
  householdName: string;
  ownerUserId: string;
  ownerEmail: string;
  planId: string;
  billingMode: string;
  subscriptionStatus: string | null;
  paymentMethod: string | null;
  btcpayInvoiceId: string | null;
  btcpayInvoiceUrl: string | null;
  stripeCustomerId: string | null;
  stripeCustomerUrl: string | null;
  stripeSubscriptionId: string | null;
  stripeSubscriptionUrl: string | null;
  stripePrimaryUrl: string | null;
  stripePrimaryLabel: string | null;
  archivedAt: string;
  archiveReason: string;
  householdCreatedAt: string | null;
  donationEventCount: number;
};

export type OpsArchivedDonationEvent = {
  id: string;
  kind: string;
  status: string;
  amountCents: number | null;
  currency: string | null;
  eventCreatedAt: string;
  completedAt: string | null;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
  stripePaymentIntentUrl: string | null;
};

export type OpsArchivedTenantDetail = OpsArchivedTenantSummary & {
  stripeSubscriptionId: string | null;
  currentPeriodEnd: string | null;
  supporterTier: string;
  supporterSince: string | null;
  compedUntil: string | null;
  compedNote: string | null;
  donationEvents: OpsArchivedDonationEvent[];
};

const ARCHIVE_REASON_LABELS: Record<string, string> = {
  household_deleted: "Household deleted",
};

export function formatArchiveReason(reason: string): string {
  return ARCHIVE_REASON_LABELS[reason] ?? reason.replaceAll("_", " ");
}

export function formatArchivedAmount(
  amountCents: number | null,
  currency: string | null,
): string {
  if (amountCents == null) return "—";
  const code = (currency ?? "EUR").toUpperCase();
  const value = amountCents / 100;
  try {
    return new Intl.NumberFormat(OPS_STAFF_LOCALE, {
      style: "currency",
      currency: code,
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${code}`;
  }
}
