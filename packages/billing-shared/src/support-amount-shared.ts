/** Supporter-chosen card amounts. The supporter decides. No catalog price. */

import type { DonationKind } from "./billing-shared";

export const SUPPORT_CURRENCY = "eur" as const;

export type SupportAmountBounds = {
  minCents: number;
  maxCents: number;
  /** Quiet suggestions. The supporter can still type another amount. */
  suggestedCents: readonly number[];
  /** Selected before the supporter picks another chip. */
  defaultCents: number;
};

/**
 * One-time sits well above the card fee and well under a mistyped thousands
 * charge. Monthly stays under the Solo tarif so it does not read as a plan.
 * Larger gifts use Bitcoin, where the wallet amount is already the supporter's.
 */
export const SUPPORT_AMOUNTS: Record<DonationKind, SupportAmountBounds> = {
  one_time: {
    minCents: 500,
    maxCents: 50_000,
    suggestedCents: [1_000, 2_500, 5_000],
    defaultCents: 2_500,
  },
  recurring: {
    minCents: 300,
    maxCents: 10_000,
    suggestedCents: [300, 500, 1_000],
    defaultCents: 500,
  },
};

export function supportAmountBounds(kind: DonationKind): SupportAmountBounds {
  return SUPPORT_AMOUNTS[kind];
}

export function isSupportAmountCents(
  kind: DonationKind,
  cents: number,
): boolean {
  if (!Number.isInteger(cents)) return false;
  const bounds = SUPPORT_AMOUNTS[kind];
  return cents >= bounds.minCents && cents <= bounds.maxCents;
}

/**
 * Euro major units to cents. A third decimal place is rejected so
 * `10,555` cannot round into a different gift.
 */
export function supportEurosToCents(euros: number): number | null {
  if (!Number.isFinite(euros)) return null;
  const cents = Math.round(euros * 100);
  if (Math.abs(euros * 100 - cents) > 1e-6) return null;
  return cents;
}

export function supportCheckoutProductName(
  kind: DonationKind,
  locale: string,
): string {
  const de = locale.toLowerCase().startsWith("de");
  if (kind === "recurring") {
    return de ? "Westara monatliche Unterstützung" : "Westara monthly support";
  }
  return de ? "Westara Unterstützung" : "Westara support";
}

export function supportCheckoutSubmitMessage(locale: string): string {
  return locale.toLowerCase().startsWith("de")
    ? "Freiwillige Unterstützung. Du hast den Betrag gewählt. Keine steuerlich absetzbare Spende."
    : "Optional support. You chose this amount. Not a tax-deductible donation.";
}
