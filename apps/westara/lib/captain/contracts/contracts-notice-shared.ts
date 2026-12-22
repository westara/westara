/** Quiet notice-by: in-app whisper + optional email. Sending the letter is not v1. */

import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";

const MS_PER_DAY = 86_400_000;

export const CONTRACT_NOTICE_WINDOW_DAYS = 14;

function utcDayMs(iso: string): number | null {
  const parsed = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

export function shouldSendContractNoticeEmail(input: {
  noticeBy: string | null | undefined;
  todayIso: string;
  sentAtIso: string | null | undefined;
  withinDays?: number;
}): boolean {
  if (!input.noticeBy) return false;
  const today = utcDayMs(input.todayIso);
  const due = utcDayMs(input.noticeBy);
  if (today == null || due == null) return false;
  const within = (input.withinDays ?? CONTRACT_NOTICE_WINDOW_DAYS) * MS_PER_DAY;
  if (due < today || due > today + within) return false;
  if (!input.sentAtIso) return true;
  const sent = Date.parse(input.sentAtIso);
  if (!Number.isFinite(sent)) return true;
  const windowStart = due - within;
  return sent < windowStart;
}

/** Active rows whose notice-by falls in the in-app window. */
export function noticeByReminders(
  rows: readonly HouseholdContractRow[],
  todayIso: string,
  withinDays = CONTRACT_NOTICE_WINDOW_DAYS,
): HouseholdContractRow[] {
  const today = utcDayMs(todayIso);
  if (today == null) return [];
  const horizon = today + withinDays * MS_PER_DAY;
  return rows.filter((row) => {
    if (row.status !== "active" || !row.noticeBy) return false;
    const due = utcDayMs(row.noticeBy);
    return due != null && due >= today && due <= horizon;
  });
}
