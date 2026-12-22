/**
 * Feedback is deleted 12 calendar months after created_at.
 * Months are UTC. A short month clamps the day (31 Jan + 1 month = 28 Feb),
 * matching Postgres `timestamp + interval`.
 */

export const FEEDBACK_RETENTION_MONTHS = 12;

/** Bound into the purge statement in place of `$NOW`. */
export const FEEDBACK_DUE_SQL = "created_at + interval '12 months' <= $NOW";

export const RETENTION_PURGE_BATCH = 500;
export const RETENTION_PURGE_MAX_BATCHES = 20;

export function addCalendarMonthsUtc(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const monthIndex = date.getUTCMonth();
  const day = date.getUTCDate();
  const shifted = monthIndex + months;
  const targetYear = year + Math.floor(shifted / 12);
  const targetMonth = ((shifted % 12) + 12) % 12;
  const lastDay = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      Math.min(day, lastDay),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}

/** True once `now` is on or after created_at plus 12 calendar months. */
export function isFeedbackDueForPurge(createdAt: Date, now: Date): boolean {
  if (Number.isNaN(createdAt.getTime()) || Number.isNaN(now.getTime())) {
    return false;
  }
  return (
    now.getTime() >=
    addCalendarMonthsUtc(createdAt, FEEDBACK_RETENTION_MONTHS).getTime()
  );
}
