/**
 * The referral reward cap. The captain-facing copy promises "Bis zu 12 Monate
 * pro Kalenderjahr"; this is the rule behind that promise, so the server can
 * refuse a credit above the cap instead of the copy being a promise the code
 * cannot hold.
 */

/** Free months a household may be credited per calendar year. */
export const REFERRAL_REWARD_MONTHS_PER_YEAR = 12;

/** Calendar year in UTC. A grant counts in the year it was credited. */
export function referralRewardCalendarYear(now: Date = new Date()): number {
  return now.getUTCFullYear();
}

/**
 * How many more months the household may be credited this year.
 * Never negative: a household already at the cap gets 0.
 */
export function referralRewardMonthsRemaining(input: {
  monthsGranted: number;
  year: number;
  now?: Date;
}): number {
  const cap = REFERRAL_REWARD_MONTHS_PER_YEAR;
  const granted = Number.isFinite(input.monthsGranted)
    ? Math.max(0, Math.trunc(input.monthsGranted))
    : 0;
  const year = input.year;
  const currentYear = referralRewardCalendarYear(input.now ?? new Date());
  // A grant from another year does not count against this year's cap.
  if (year !== currentYear) return cap;
  return Math.max(0, cap - granted);
}

/** True when one more month still fits inside the cap. */
export function referralRewardMonthAllowed(input: {
  monthsGranted: number;
  year: number;
  now?: Date;
}): boolean {
  return referralRewardMonthsRemaining(input) >= 1;
}
