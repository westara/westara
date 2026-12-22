/**
 * Optional category on a confirmed merchant. Empty means no lock.
 * The same list applies to every household. A Regel still wins later.
 */

import { BUDGET_EXPENSE_CATEGORY_VALUES } from "@/lib/captain/budget/budget-categories-shared";
import { merchantLogoBookingQuery } from "@/lib/captain/merchants/merchant-logo-query-shared";
import { merchantLogoLabelText } from "@/lib/captain/merchants/merchant-logo-queue-shared";

/** Not a product type. A lock must not invent these. */
const MERCHANT_CATEGORY_LOCK_BLOCKED = new Set([
  "Account transfer",
  "Miscellaneous",
  "Other",
]);

export type MerchantCategoryLock = {
  /** Cleaned company token, the same text stored on the merchant row. */
  label: string;
  category: string;
};

export function isMerchantCategoryLock(value: string): boolean {
  const category = value.trim();
  return (
    (BUDGET_EXPENSE_CATEGORY_VALUES as readonly string[]).includes(category) &&
    !MERCHANT_CATEGORY_LOCK_BLOCKED.has(category)
  );
}

/**
 * Cleaned label a booking would share with a merchant row, or null.
 * A two-word shop still locks. Logo.dev does not receive that name.
 */
export function merchantCategoryLockLabel(
  description: string | null | undefined,
): string | null {
  const query = merchantLogoBookingQuery(description);
  if (!query) return null;
  const raw = query.kind === "domain" ? query.domain : query.descriptor;
  return merchantLogoLabelText(raw);
}

/**
 * Category for this booking when a pinned merchant has one.
 * People, card readers with no category, and unknown shops stay null.
 */
export function merchantCategoryForBooking(
  description: string | null | undefined,
  locks: readonly MerchantCategoryLock[] | null | undefined,
): string | null {
  if (!locks?.length) return null;
  const label = merchantCategoryLockLabel(description);
  if (!label) return null;
  for (const lock of locks) {
    if (lock.label !== label) continue;
    return isMerchantCategoryLock(lock.category) ? lock.category : null;
  }
  return null;
}
