/**
 * Support queue for /ops/support. Day chips use the Berlin calendar.
 * The first-reply rule is two working days, so the chip does not count hours.
 */

import type { OpsStatusKey } from "@/lib/ops/ops-status-tone";

export const OPS_SUPPORT_QUEUE_QUERY_KEY = ["ops-support-queue"] as const;
export const OPS_SUPPORT_SEARCH_MIN = 2;
export const OPS_SUPPORT_QUEUE_FETCH_LIMIT = 200;
export const OPS_SUPPORT_PREVIEW_MAX = 140;
export const OPS_SUPPORT_TIME_ZONE = "Europe/Berlin";

export const OPS_SUPPORT_QUEUE_VIEWS = [
  { id: "due", label: "Due today" },
  { id: "urgent", label: "S0–S1" },
  { id: "privacy", label: "Privacy" },
  { id: "open", label: "All open" },
] as const;

export type OpsSupportQueueView =
  (typeof OPS_SUPPORT_QUEUE_VIEWS)[number]["id"];

export const OPS_SUPPORT_SEVERITIES = ["S0", "S1", "S2", "S3"] as const;
export type OpsSupportSeverity = (typeof OPS_SUPPORT_SEVERITIES)[number];

export type OpsSupportQueueTicket = {
  ref: string;
  status: string;
  severity: OpsSupportSeverity | null;
  category: string;
  subject: string;
  email: string;
  name: string | null;
  planHint: string | null;
  createdAt: string;
  /** Reply, note, or triage. The queue column uses this, not arrival. */
  lastActivityAt: string;
  slaDueAt: string;
  firstReplyAt: string | null;
  preview: string;
};

export type OpsSupportQueuePayload = {
  tickets: OpsSupportQueueTicket[];
  truncated: boolean;
};

export type OpsSupportQueueCounts = Record<OpsSupportQueueView, number>;

export type OpsSupportSlaTone =
  | "overdue"
  | "today"
  | "later"
  | "waiting"
  | "replied";

const TOPIC_LABELS: Record<string, string> = {
  question: "Question",
  bug: "Bug",
  billing: "Billing",
  privacy: "Privacy",
  feature_request: "Feature",
  other: "Other",
};

export function parseOpsSupportQueueView(
  value: string | null | undefined,
): OpsSupportQueueView {
  if (
    value === "due" ||
    value === "urgent" ||
    value === "privacy" ||
    value === "open"
  ) {
    return value;
  }
  return "due";
}

export function opsSupportSeverity(
  value: string | null | undefined,
): OpsSupportSeverity | null {
  if (value === "S0" || value === "S1" || value === "S2" || value === "S3") {
    return value;
  }
  return null;
}

export function opsSupportTopicLabel(category: string): string {
  return TOPIC_LABELS[category] ?? category;
}

export function opsSupportStatusLabel(status: string): string {
  if (status === "open") return "Open";
  if (status === "waiting") return "Waiting";
  if (status === "closed") return "Closed";
  if (status === "spam") return "Spam";
  return status;
}

/** One line for the phone card. Collapses whitespace and caps the length. */
export function opsSupportPreview(body: string): string {
  const line = body.replace(/\s+/g, " ").trim();
  if (line.length <= OPS_SUPPORT_PREVIEW_MAX) return line;
  return `${line.slice(0, OPS_SUPPORT_PREVIEW_MAX - 1).trimEnd()}…`;
}

const BERLIN_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: OPS_SUPPORT_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const DUE_DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});

/** Calendar day in Berlin, `YYYY-MM-DD`. */
export function opsSupportBerlinDay(instant: Date): string {
  return BERLIN_DAY.format(instant);
}

function addCivilDays(yyyyMmDd: string, days: number): string {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatDueDay(yyyyMmDd: string): string {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1, 12));
  return DUE_DAY.format(date);
}

export type OpsSupportSlaInput = {
  status: string;
  slaDueAt: string;
  firstReplyAt: string | null;
};

export function isOpsSupportDueToday(
  ticket: OpsSupportSlaInput,
  now: Date,
): boolean {
  if (ticket.status !== "open" || ticket.firstReplyAt) return false;
  const due = new Date(ticket.slaDueAt);
  if (Number.isNaN(due.getTime())) return false;
  return opsSupportBerlinDay(due) <= opsSupportBerlinDay(now);
}

export function opsSupportSlaChip(
  ticket: OpsSupportSlaInput,
  now: Date,
): { label: string; tone: OpsSupportSlaTone } {
  if (ticket.status === "closed") return { label: "Closed", tone: "later" };
  if (ticket.status === "spam") return { label: "Spam", tone: "later" };
  if (ticket.status === "waiting") {
    return { label: "Waiting on user", tone: "waiting" };
  }
  if (ticket.firstReplyAt) {
    return { label: "Replied", tone: "replied" };
  }
  const due = new Date(ticket.slaDueAt);
  if (Number.isNaN(due.getTime())) {
    return { label: "—", tone: "later" };
  }
  const dueDay = opsSupportBerlinDay(due);
  const today = opsSupportBerlinDay(now);
  if (dueDay < today) return { label: "Overdue", tone: "overdue" };
  if (dueDay === today) return { label: "Due today", tone: "today" };
  if (dueDay === addCivilDays(today, 1)) {
    return { label: "Due tomorrow", tone: "later" };
  }
  return { label: `Due ${formatDueDay(dueDay)}`, tone: "later" };
}

/** Tone key for StatusPill. Later, waiting, and replied stay grey. */
export function opsSupportSlaPillStatus(tone: OpsSupportSlaTone): OpsStatusKey {
  if (tone === "overdue") return "error";
  if (tone === "today") return "pending";
  return "idle";
}

export function opsSupportSeverityPillStatus(
  severity: OpsSupportSeverity,
): OpsStatusKey {
  if (severity === "S0") return "error";
  if (severity === "S1") return "warn";
  return "idle";
}

export function opsSupportStatusPillStatus(status: string): OpsStatusKey {
  if (status === "open") return "open";
  return "idle";
}

/**
 * Waiting uses the ops accent chip so it does not share Open's amber pill.
 * Other statuses stay on StatusPill.
 */
export function opsSupportStatusAppearance(
  status: string,
): "accent" | "status" {
  return status === "waiting" ? "accent" : "status";
}

export function selectOpsSupportQueue(
  tickets: readonly OpsSupportQueueTicket[],
  view: OpsSupportQueueView,
  now: Date,
): OpsSupportQueueTicket[] {
  if (view === "open") return [...tickets];
  if (view === "urgent") {
    return tickets.filter(
      (ticket) => ticket.severity === "S0" || ticket.severity === "S1",
    );
  }
  if (view === "privacy") {
    return tickets.filter((ticket) => ticket.category === "privacy");
  }
  return tickets.filter((ticket) => isOpsSupportDueToday(ticket, now));
}

export type OpsSupportDigestRow = {
  status: string;
  severity: string | null;
  category: string;
  createdAt: string;
  slaDueAt: string;
  firstReplyAt: string | null;
};

export type OpsSupportDigestCounts = {
  due: number;
  open: number;
  urgent: number;
  privacy: number;
  /** Oldest open ticket that still has no first reply. */
  oldestUnansweredAt: string | null;
};

/** Aggregate counts for the bot digest. No refs, names, or message text. */
export function summarizeOpsSupportDigest(
  rows: readonly OpsSupportDigestRow[],
  now: Date,
): OpsSupportDigestCounts {
  let due = 0;
  let urgent = 0;
  let privacy = 0;
  let oldestUnansweredAt: string | null = null;
  for (const row of rows) {
    const severity = opsSupportSeverity(row.severity);
    if (isOpsSupportDueToday(row, now)) due += 1;
    if (severity === "S0" || severity === "S1") urgent += 1;
    if (row.category === "privacy") privacy += 1;
    if (row.status === "open" && !row.firstReplyAt) {
      if (!oldestUnansweredAt || row.createdAt < oldestUnansweredAt) {
        oldestUnansweredAt = row.createdAt;
      }
    }
  }
  return {
    due,
    open: rows.length,
    urgent,
    privacy,
    oldestUnansweredAt,
  };
}

export function countOpsSupportQueue(
  tickets: readonly OpsSupportQueueTicket[],
  now: Date,
): OpsSupportQueueCounts {
  return {
    due: selectOpsSupportQueue(tickets, "due", now).length,
    urgent: selectOpsSupportQueue(tickets, "urgent", now).length,
    privacy: selectOpsSupportQueue(tickets, "privacy", now).length,
    open: tickets.length,
  };
}

/** Bound pattern for ilike. Null when the query is too short. */
export function opsSupportSearchPattern(raw: string): string | null {
  const needle = raw
    .trim()
    .slice(0, 120)
    .replace(/[%_\\]/g, "");
  if (needle.length < OPS_SUPPORT_SEARCH_MIN) return null;
  return `%${needle}%`;
}

/** Next or previous ref in the open queue. Stays put at either end. */
export function opsSupportQueueNeighbor(
  refs: readonly string[],
  current: string,
  direction: 1 | -1,
): string | null {
  const index = refs.indexOf(current);
  if (index < 0) return null;
  return refs[index + direction] ?? null;
}

/** Unanswered first, then the soonest first-reply due date. */
export function sortOpsSupportQueue(
  tickets: readonly OpsSupportQueueTicket[],
): OpsSupportQueueTicket[] {
  return tickets.toSorted((a, b) => {
    const reply =
      Number(Boolean(a.firstReplyAt)) - Number(Boolean(b.firstReplyAt));
    if (reply !== 0) return reply;
    const sla = a.slaDueAt.localeCompare(b.slaDueAt);
    if (sla !== 0) return sla;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function opsSupportEmptyCopy(
  view: OpsSupportQueueView,
  counts: OpsSupportQueueCounts,
): { title: string; message: string } | null {
  if (counts.open === 0) {
    return {
      title: "No open tickets",
      message: "New tickets from Hilfe & Kontakt land here.",
    };
  }
  if (counts[view] > 0) return null;
  if (view === "due") {
    return {
      title: "Nothing due today",
      message: "Other open tickets are in All open.",
    };
  }
  if (view === "urgent") {
    return {
      title: "No S0–S1 tickets",
      message: "Severity shows here after triage.",
    };
  }
  if (view === "privacy") {
    return {
      title: "No open privacy tickets",
      message: "Privacy requests show here.",
    };
  }
  return {
    title: "No open tickets",
    message: "New tickets from Hilfe & Kontakt land here.",
  };
}
