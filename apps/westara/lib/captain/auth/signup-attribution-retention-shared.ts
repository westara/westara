/**
 * Sign-up source and campaign tags (`signup_attributions`) are deleted
 * 12 calendar months after the row was written at sign-up (`created_at`).
 * Privacy §3 promises this. Same month math as feedback retention.
 * The job runs weekly, so rows go 7 days early: no row ever outlives
 * 12 months between two runs (Legal L-57).
 */

import { addCalendarMonthsUtc } from "@/lib/captain/feedback/feedback-retention-shared";

export const SIGNUP_ATTRIBUTION_RETENTION_MONTHS = 12;

/** Weekly job margin: purge this many days before the 12 months end. */
export const SIGNUP_ATTRIBUTION_PURGE_MARGIN_DAYS = 7;

/** Bound into the purge statement in place of `$NOW`. */
export const SIGNUP_ATTRIBUTION_DUE_SQL =
  "created_at + interval '12 months' - interval '7 days' <= $NOW";

/** True once `now` is on or after created_at plus 12 calendar months minus the margin. */
export function isSignupAttributionDueForPurge(
  createdAt: Date,
  now: Date,
): boolean {
  if (Number.isNaN(createdAt.getTime()) || Number.isNaN(now.getTime())) {
    return false;
  }
  return (
    now.getTime() >=
    addCalendarMonthsUtc(
      createdAt,
      SIGNUP_ATTRIBUTION_RETENTION_MONTHS,
    ).getTime() -
      SIGNUP_ATTRIBUTION_PURGE_MARGIN_DAYS * 86_400_000
  );
}
