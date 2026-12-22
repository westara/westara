/**
 * Waiting clock and retention horizon for Hilfe & Kontakt.
 * Auto-close is 7 Berlin calendar days. Body purge is a later job.
 */

import { opsSupportBerlinDay } from "@/lib/ops/ops-support-queue-shared";

export const OPS_SUPPORT_WAITING_CLOSE_DAYS = 7;
export const OPS_SUPPORT_CLOSED_PURGE_MONTHS = 12;
export const OPS_SUPPORT_SPAM_PURGE_DAYS = 30;

export const OPS_SUPPORT_WAITING_EVENT = "Status → Waiting";
export const OPS_SUPPORT_AUTO_CLOSE_EVENT = "Auto-closed after 7 days waiting";

const DAY_MS = 86_400_000;

function civilDayNumber(yyyyMmDd: string): number {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  return Math.floor(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) / DAY_MS);
}

/** Berlin calendar days from `from` to `to`. Negative when `to` is earlier. */
export function opsSupportBerlinDayDelta(from: Date, to: Date): number {
  return (
    civilDayNumber(opsSupportBerlinDay(to)) -
    civilDayNumber(opsSupportBerlinDay(from))
  );
}

/**
 * Horizon written when a ticket closes.
 * Closed is 12 months. Spam is 30 days.
 */
/**
 * A closed or spam ticket may be deleted once `purgeAfter` is due.
 * Contract-relevant tickets stay until a contract link carries the facts.
 * That table is not in this schema, so those rows are never selected here.
 */
export function supportTicketPurgeAllowed(input: {
  purgeAfter: Date | null;
  contractRelevant: boolean;
  now: Date;
}): boolean {
  if (input.contractRelevant) return false;
  if (!input.purgeAfter || Number.isNaN(input.purgeAfter.getTime())) {
    return false;
  }
  if (Number.isNaN(input.now.getTime())) return false;
  return input.purgeAfter.getTime() <= input.now.getTime();
}

export function opsSupportPurgeAfter(
  closedAt: Date,
  status: "closed" | "spam",
): Date {
  const next = new Date(closedAt.getTime());
  if (status === "spam") {
    next.setUTCDate(next.getUTCDate() + OPS_SUPPORT_SPAM_PURGE_DAYS);
    return next;
  }
  next.setUTCMonth(next.getUTCMonth() + OPS_SUPPORT_CLOSED_PURGE_MONTHS);
  return next;
}

export function opsSupportAutoCloseDue(input: {
  status: string;
  lastActivityAt: Date;
  now: Date;
  latestInboundAt?: Date | null;
}): boolean {
  if (input.status !== "waiting") return false;
  if (Number.isNaN(input.lastActivityAt.getTime())) return false;
  if (Number.isNaN(input.now.getTime())) return false;
  const inbound = input.latestInboundAt;
  if (
    inbound &&
    !Number.isNaN(inbound.getTime()) &&
    inbound.getTime() > input.lastActivityAt.getTime()
  ) {
    return false;
  }
  return (
    opsSupportBerlinDayDelta(input.lastActivityAt, input.now) >=
    OPS_SUPPORT_WAITING_CLOSE_DAYS
  );
}

export type OpsSupportAutoCloseRow = {
  id: string;
  status: string;
  lastActivityAt: string;
  latestInboundAt: string | null;
};

/** Ids the auto-close job may close. Recent activity and non-waiting rows stay. */
export function selectOpsSupportAutoCloseIds(
  rows: readonly OpsSupportAutoCloseRow[],
  now: Date,
): string[] {
  const ids: string[] = [];
  for (const row of rows) {
    const lastActivityAt = new Date(row.lastActivityAt);
    const latestInboundAt = row.latestInboundAt
      ? new Date(row.latestInboundAt)
      : null;
    if (
      opsSupportAutoCloseDue({
        status: row.status,
        lastActivityAt,
        now,
        latestInboundAt,
      })
    ) {
      ids.push(row.id);
    }
  }
  return ids;
}

/**
 * What a successful outbound reply writes.
 * The first reply keeps its stamp. A repeat reply resets the waiting clock
 * without a second status event.
 */
export function opsSupportReplyStatusPatch(input: {
  status: string;
  firstReplyAt: Date | null;
  sentAt: Date;
}): {
  status: "waiting";
  firstReplyAt: Date;
  lastActivityAt: Date;
  updatedAt: Date;
  closedAt: null;
  purgeAfter: null;
  eventBody: string | null;
} {
  return {
    status: "waiting",
    firstReplyAt: input.firstReplyAt ?? input.sentAt,
    lastActivityAt: input.sentAt,
    updatedAt: input.sentAt,
    closedAt: null,
    purgeAfter: null,
    eventBody: input.status === "waiting" ? null : OPS_SUPPORT_WAITING_EVENT,
  };
}
