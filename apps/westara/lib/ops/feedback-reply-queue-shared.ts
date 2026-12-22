/**
 * Reply-queue rules for the ops feedback inbox.
 * Plain filters and status — no model calls on feedback text.
 */

import { sanitizeFeedbackPagePath } from "@/lib/captain/feedback/feedback-page-path-shared";

export const OPS_FEEDBACK_REPLY_STATUSES = [
  "offen",
  "beantwortet",
  "keine",
] as const;

export type OpsFeedbackReplyStatus =
  (typeof OPS_FEEDBACK_REPLY_STATUSES)[number];

export const OPS_FEEDBACK_REPLY_STATUS_LABELS: Record<
  OpsFeedbackReplyStatus,
  string
> = {
  offen: "Offen",
  beantwortet: "Beantwortet",
  keine: "Keine Antwort gewünscht",
};

export const OPS_FEEDBACK_REPLY_WISHES = ["yes", "no"] as const;

export type OpsFeedbackReplyWish = (typeof OPS_FEEDBACK_REPLY_WISHES)[number];

/** SaaS tariffs staff can filter. Sovereign ids stay valid if a row has one. */
export const OPS_FEEDBACK_PLAN_FILTERS = [
  "saas_free",
  "saas_pro",
  "saas_family",
] as const;

export const OPS_FEEDBACK_PLAN_FILTER_LABELS: Record<
  (typeof OPS_FEEDBACK_PLAN_FILTERS)[number],
  string
> = {
  saas_free: "Free",
  saas_pro: "Solo",
  saas_family: "Family",
};

/** Flag rows this many calendar months before the 12-month cap. */
export const FEEDBACK_DELETION_SOON_MONTHS = 11;

export const FEEDBACK_RETENTION_MONTHS = 12;

/**
 * POSIX pattern shared with Postgres `~`.
 * Matches a stamp line, not a mention in the middle of a sentence.
 */
export const FEEDBACK_ANSWERED_NOTE_SQL_PATTERN = String.raw`(^|\n)[ \t]*(Marked answered ·|Sent [A-Z]{2} ·)`;

const MARKED_ANSWERED_LINE_RE =
  /^Marked answered · ([0-9a-f-]{36}) · (\d{4}-\d{2}-\d{2}T[0-9:.]+Z)\s*$/i;

const SENT_ANSWERED_LINE_RE =
  /^Sent [A-Z]{2} · \S+ · (\d{4}-\d{2}-\d{2}T[0-9:.]+Z)(?: · ([0-9a-f-]{36}))?\s*$/i;

export type FeedbackAnswerProof = {
  answeredAt: string | null;
  answeredByUserId: string | null;
};

export function feedbackNoteLooksAnswered(
  note: string | null | undefined,
): boolean {
  if (!note) return false;
  return new RegExp(FEEDBACK_ANSWERED_NOTE_SQL_PATTERN).test(note);
}

export function parseFeedbackAnswerProof(
  note: string | null | undefined,
): FeedbackAnswerProof {
  let latestAt: number | null = null;
  let latestBy: { at: number; id: string } | null = null;

  for (const line of (note ?? "").split("\n")) {
    const trimmed = line.trim();
    const marked = MARKED_ANSWERED_LINE_RE.exec(trimmed);
    const sent = marked ? null : SENT_ANSWERED_LINE_RE.exec(trimmed);
    const iso = marked?.[2] ?? sent?.[1];
    const by = marked?.[1] ?? sent?.[2] ?? null;
    if (!iso) continue;
    const at = Date.parse(iso);
    if (Number.isNaN(at)) continue;
    if (latestAt == null || at >= latestAt) latestAt = at;
    if (by && (latestBy == null || at >= latestBy.at)) {
      latestBy = { at, id: by };
    }
  }

  return {
    answeredAt: latestAt == null ? null : new Date(latestAt).toISOString(),
    answeredByUserId: latestBy?.id ?? null,
  };
}

export function buildFeedbackMarkedAnsweredLine(input: {
  actorUserId: string;
  now?: Date;
}): string {
  const iso = (input.now ?? new Date()).toISOString();
  return `Marked answered · ${input.actorUserId} · ${iso}`;
}

export function deriveOpsFeedbackReplyStatus(input: {
  replyRequested: boolean;
  answeredAt: string | null;
}): OpsFeedbackReplyStatus {
  if (input.answeredAt) return "beantwortet";
  if (input.replyRequested) return "offen";
  return "keine";
}

export function isOpsFeedbackReplyStatus(
  value: string,
): value is OpsFeedbackReplyStatus {
  return (OPS_FEEDBACK_REPLY_STATUSES as readonly string[]).includes(value);
}

/** Add calendar months in UTC, clamping the day (31 Jan + 1 month → 28/29 Feb). */
export function addUtcMonths(date: Date, months: number): Date {
  const next = new Date(date.getTime());
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
  ).getUTCDate();
  next.setUTCDate(Math.min(day, lastDay));
  return next;
}

/** True when the row is strictly older than 11 months (“wird bald gelöscht”). */
export function isFeedbackDeletionSoon(
  createdAtIso: string,
  now: Date = new Date(),
): boolean {
  const created = new Date(createdAtIso);
  if (Number.isNaN(created.getTime())) return false;
  const cutoff = addUtcMonths(now, -FEEDBACK_DELETION_SOON_MONTHS);
  return created.getTime() < cutoff.getTime();
}

export function feedbackDisplayPagePath(
  pageUrl: string | null | undefined,
): string | null {
  if (!pageUrl?.trim()) return null;
  const sanitized = sanitizeFeedbackPagePath(pageUrl);
  return sanitized?.trim() ? sanitized : null;
}

export type OpsFeedbackReplyCounts = {
  offen: number;
  beantwortet: number;
  keine: number;
};

export function countFeedbackReplyStatuses(
  items: readonly { replyStatus: OpsFeedbackReplyStatus }[],
): OpsFeedbackReplyCounts {
  const counts: OpsFeedbackReplyCounts = {
    offen: 0,
    beantwortet: 0,
    keine: 0,
  };
  for (const item of items) counts[item.replyStatus] += 1;
  return counts;
}

/**
 * Offen first, oldest first. Everything else newest first.
 * Matches the inbox ORDER BY.
 */
export function compareFeedbackReplyQueue(
  a: { replyStatus: OpsFeedbackReplyStatus; createdAt: string },
  b: { replyStatus: OpsFeedbackReplyStatus; createdAt: string },
): number {
  const aOpen = a.replyStatus === "offen" ? 0 : 1;
  const bOpen = b.replyStatus === "offen" ? 0 : 1;
  if (aOpen !== bOpen) return aOpen - bOpen;
  if (a.replyStatus === "offen" && b.replyStatus === "offen") {
    return a.createdAt.localeCompare(b.createdAt);
  }
  return b.createdAt.localeCompare(a.createdAt);
}

export type FeedbackReplyFilterRow = {
  body: string;
  createdAt: string;
  replyRequested: boolean;
  internalNote: string | null;
  planId: string | null;
  pageUrl: string | null;
};

export type FeedbackReplyFilterInput = {
  q: string;
  replyWish: "" | OpsFeedbackReplyWish;
  replyStatus: "" | OpsFeedbackReplyStatus;
  plan: string;
  pagePath: string;
  from: string;
  to: string;
};

function includesFold(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle.trim().toLowerCase());
}

/** Spec for the inbox SQL filters. `q` matches the feedback text, not the email. */
export function feedbackMatchesReplyFilters(
  row: FeedbackReplyFilterRow,
  filters: FeedbackReplyFilterInput,
): boolean {
  const q = filters.q.trim();
  if (q && !includesFold(row.body, q)) return false;

  if (filters.replyWish === "yes" && row.replyRequested !== true) return false;
  if (filters.replyWish === "no" && row.replyRequested === true) return false;

  const proof = parseFeedbackAnswerProof(row.internalNote);
  const status = deriveOpsFeedbackReplyStatus({
    replyRequested: row.replyRequested,
    answeredAt: proof.answeredAt,
  });
  if (filters.replyStatus && status !== filters.replyStatus) return false;

  if (filters.plan && row.planId !== filters.plan) return false;

  const pageNeedle = filters.pagePath.trim();
  if (pageNeedle) {
    const path = row.pageUrl ?? "";
    if (!includesFold(path, pageNeedle)) return false;
  }

  const created = new Date(row.createdAt).getTime();
  if (filters.from) {
    const start = Date.parse(`${filters.from}T00:00:00.000Z`);
    if (!Number.isNaN(start) && created < start) return false;
  }
  if (filters.to) {
    const end = Date.parse(`${filters.to}T23:59:59.999Z`);
    if (!Number.isNaN(end) && created > end) return false;
  }

  return true;
}
