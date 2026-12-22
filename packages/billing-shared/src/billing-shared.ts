/** Client-safe billing types. */

import type { CryptoDonationOption } from "./crypto-donations-shared";

export type DonationKind = "one_time" | "recurring";

export type SupporterTier = "none" | "one_time" | "recurring";

export type DonationEventStatus =
  | "pending"
  | "completed"
  | "failed"
  | "canceled";

export type SupportPanelSnapshot = {
  /** Stripe Checkout enabled via DONATION_STRIPE_ENABLED. */
  stripeDonationsEnabled: boolean;
  stripeConfigured: boolean;
  cryptoDonations: CryptoDonationOption[];
  hasCryptoDonations: boolean;
  donationsAvailable: boolean;
  supporterTier: SupporterTier;
  supporterSince: string | null;
  isOwner: boolean;
  householdName: string;
};

export function parseSupporterTier(
  value: string | null | undefined,
): SupporterTier {
  if (value === "one_time" || value === "recurring") return value;
  return "none";
}

export function parseDonationKind(value: string): DonationKind | null {
  if (value === "one_time" || value === "recurring") return value;
  return null;
}
