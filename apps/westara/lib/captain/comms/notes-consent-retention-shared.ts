/**
 * Notes consent proof stays while the captain is subscribed
 * (`confirmed` or `pending`). After withdrawal or account deletion, keep it
 * until the end of the third calendar year after the year it ended
 * (§§ 195, 199 BGB). Deletion is due from 1 January of year(end) + 4,
 * on the Europe/Berlin civil calendar. January is CET (UTC+1).
 *
 * Withdrawn 15.03.2026 → deletable from 01.01.2030 00:00 Europe/Berlin,
 * which is 2029-12-31T23:00:00.000Z. Not before.
 */

/** Bound into the purge statement in place of `$NOW`. */
export const NOTES_CONSENT_DUE_SQL = `
status NOT IN ('confirmed', 'pending')
AND COALESCE(ended_at, withdrawn_at) IS NOT NULL
AND (
  date_trunc('year', COALESCE(ended_at, withdrawn_at) AT TIME ZONE 'Europe/Berlin')
  + interval '4 years'
) <= ($NOW AT TIME ZONE 'Europe/Berlin')
`.trim();

const BERLIN_YEAR = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  year: "numeric",
});

export function berlinCivilYear(instant: Date): number {
  const year = BERLIN_YEAR.formatToParts(instant).find(
    (part) => part.type === "year",
  )?.value;
  if (!year) throw new Error("Europe/Berlin year unavailable");
  return Number(year);
}

/** 1 January 00:00 Europe/Berlin of year(end) + 4, as a UTC instant. */
export function notesConsentDeletableFrom(endedAt: Date): Date {
  const year = berlinCivilYear(endedAt);
  return new Date(Date.UTC(year + 4, 0, 1) - 60 * 60 * 1000);
}

export function notesConsentEndedAt(row: {
  endedAt: Date | null;
  withdrawnAt: Date | null;
}): Date | null {
  return row.endedAt ?? row.withdrawnAt;
}

/**
 * Subscribed rows are never due. A row with no end timestamp is kept.
 * `now` equal to the Berlin new-year instant is due; the previous millisecond is not.
 */
export function isNotesConsentDueForPurge(
  row: {
    status: string;
    endedAt: Date | null;
    withdrawnAt: Date | null;
  },
  now: Date,
): boolean {
  if (row.status === "confirmed" || row.status === "pending") return false;
  const endedAt = notesConsentEndedAt(row);
  if (
    !endedAt ||
    Number.isNaN(endedAt.getTime()) ||
    Number.isNaN(now.getTime())
  ) {
    return false;
  }
  return now.getTime() >= notesConsentDeletableFrom(endedAt).getTime();
}
