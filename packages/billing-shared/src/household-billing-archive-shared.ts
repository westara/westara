/** Reasons stored on immutable billing archive rows. */
export const HOUSEHOLD_BILLING_ARCHIVE_REASON = {
  householdDeleted: "household_deleted",
} as const;

export type HouseholdBillingArchiveReason =
  (typeof HOUSEHOLD_BILLING_ARCHIVE_REASON)[keyof typeof HOUSEHOLD_BILLING_ARCHIVE_REASON];
