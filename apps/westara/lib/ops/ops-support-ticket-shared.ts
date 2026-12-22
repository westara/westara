/**
 * Hilfe & Kontakt ticket. Opening it does not send mail.
 * Triage may set status and severity, and that write is an event line.
 */

import {
  type OpsSupportQueueView,
  type OpsSupportSeverity,
  opsSupportBerlinDay,
  opsSupportSeverity,
  opsSupportStatusLabel,
} from "@/lib/ops/ops-support-queue-shared";
import { buildOpsTenantSupportPath } from "@/lib/ops/tenant-search-shared";

const SUPPORT_REF = /^W-\d{1,12}$/;
const HOUSEHOLD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OpsSupportTicketMessage = {
  id: string;
  kind: string;
  body: string;
  createdAt: string;
  sentAt: string | null;
  authorName: string | null;
};

export type OpsSupportTicketDetail = {
  ref: string;
  status: string;
  severity: OpsSupportSeverity | null;
  category: string;
  subject: string;
  email: string;
  name: string | null;
  planHint: string | null;
  locale: string;
  householdId: string | null;
  createdAt: string;
  slaDueAt: string;
  firstReplyAt: string | null;
  confirmationSentAt: string | null;
  messages: OpsSupportTicketMessage[];
};

export type OpsSupportThreadEntry =
  | { type: "message"; at: string; message: OpsSupportTicketMessage }
  | { type: "confirmation"; at: string };

export function isOpsSupportRef(value: string): boolean {
  return SUPPORT_REF.test(value);
}

export function opsSupportQueuePath(view: OpsSupportQueueView): string {
  return view === "due" ? "/ops/support" : `/ops/support?view=${view}`;
}

export function opsSupportTicketPath(
  ref: string,
  view: OpsSupportQueueView,
): string {
  const path = `/ops/support/${encodeURIComponent(ref)}`;
  return view === "due" ? path : `${path}?view=${view}`;
}

/**
 * Household page, Support tab. Null when the ticket has no household.
 * A ticket ref rides along so the household page can return to that case.
 */
export function opsSupportHouseholdPath(
  householdId: string | null,
  ticketRef?: string | null,
): string | null {
  if (!householdId || !HOUSEHOLD_ID.test(householdId)) return null;
  const path = buildOpsTenantSupportPath(householdId);
  if (ticketRef && isOpsSupportRef(ticketRef)) {
    return `${path}&ticket=${encodeURIComponent(ticketRef)}`;
  }
  return path;
}

export function opsSupportMessageLabel(kind: string): string {
  if (kind === "inbound") return "Inbound";
  if (kind === "outbound") return "Reply";
  if (kind === "note") return "Internal note";
  if (kind === "event") return "History";
  return kind;
}

export function opsSupportMessageByline(
  message: Pick<OpsSupportTicketMessage, "kind" | "authorName">,
  requesterName: string | null,
): string {
  if (message.kind === "inbound") {
    return requesterName?.trim() || "Requester";
  }
  return message.authorName?.trim() || "System";
}

export const OPS_SUPPORT_STATUSES = [
  "open",
  "waiting",
  "closed",
  "spam",
] as const;
export type OpsSupportStatus = (typeof OPS_SUPPORT_STATUSES)[number];

export function isOpsSupportStatus(value: string): value is OpsSupportStatus {
  return (OPS_SUPPORT_STATUSES as readonly string[]).includes(value);
}

export type OpsSupportTriageInput = {
  status: OpsSupportStatus;
  severity: OpsSupportSeverity | null;
};

export type OpsSupportTriageConfirm = "close" | "spam" | "reopen";

export type OpsSupportTriagePlan = {
  changed: boolean;
  confirm: OpsSupportTriageConfirm | null;
  /** History line. Null when nothing changed. */
  eventBody: string | null;
  closedAt: "set" | "clear" | "keep";
};

function isTerminalStatus(status: string): boolean {
  return status === "closed" || status === "spam";
}

/** What a triage save will write. Closed and spam move the retention clock. */
export function opsSupportTriagePlan(
  current: { status: string; severity: OpsSupportSeverity | null },
  next: OpsSupportTriageInput,
): OpsSupportTriagePlan {
  const statusChanged = current.status !== next.status;
  const severityChanged = current.severity !== next.severity;
  const parts: string[] = [];
  if (statusChanged) {
    parts.push(`Set status to ${opsSupportStatusLabel(next.status)}.`);
  }
  if (severityChanged) {
    parts.push(
      next.severity ? `Set severity to ${next.severity}.` : "Cleared severity.",
    );
  }
  let closedAt: OpsSupportTriagePlan["closedAt"] = "keep";
  let confirm: OpsSupportTriageConfirm | null = null;
  const wasTerminal = isTerminalStatus(current.status);
  const willTerminal = isTerminalStatus(next.status);
  if (!wasTerminal && willTerminal) {
    closedAt = "set";
    confirm = next.status === "spam" ? "spam" : "close";
  } else if (wasTerminal && !willTerminal) {
    closedAt = "clear";
    confirm = "reopen";
  }
  return {
    changed: statusChanged || severityChanged,
    confirm,
    eventBody: parts.length > 0 ? parts.join(" ") : null,
    closedAt,
  };
}

function addCalendarMonths(yyyyMmDd: string, months: number): string {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  const index = (month ?? 1) - 1 + months;
  const nextYear = (year ?? 1970) + Math.floor(index / 12);
  const nextMonth = ((index % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth + 1, 0)).getUTCDate();
  const nextDay = Math.min(day ?? 1, lastDay);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${nextYear}-${pad(nextMonth + 1)}-${pad(nextDay)}`;
}

const CIVIL_DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatCivilDay(yyyyMmDd: string): string {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1, 12));
  return CIVIL_DAY.format(date);
}

/** Berlin calendar day one month after the ticket was received. */
export function opsSupportPrivacyDueDay(createdAtIso: string): string | null {
  const created = new Date(createdAtIso);
  if (Number.isNaN(created.getTime())) return null;
  return addCalendarMonths(opsSupportBerlinDay(created), 1);
}

/**
 * Legal clock for a privacy ticket. Separate from the two-working-day reply.
 * Null when the received time cannot be read.
 */
export function opsSupportPrivacyNotice(createdAtIso: string): string | null {
  const created = new Date(createdAtIso);
  const due = opsSupportPrivacyDueDay(createdAtIso);
  if (!due || Number.isNaN(created.getTime())) return null;
  const received = formatCivilDay(opsSupportBerlinDay(created));
  return `Privacy request. Resolution due ${formatCivilDay(due)} (received ${received}, plus 1 calendar month). Internal only.`;
}

export function parseOpsSupportTriage(
  value: unknown,
): OpsSupportTriageInput | null {
  if (!value || typeof value !== "object") return null;
  const body = value as { status?: unknown; severity?: unknown };
  if (typeof body.status !== "string" || !isOpsSupportStatus(body.status)) {
    return null;
  }
  if (body.severity === null) return { status: body.status, severity: null };
  if (typeof body.severity !== "string") return null;
  const severity = opsSupportSeverity(body.severity);
  if (!severity) return null;
  return { status: body.status, severity };
}

/** Status and severity lines, newest first. They stay out of the thread. */
export function opsSupportHistory(
  detail: Pick<OpsSupportTicketDetail, "messages">,
): OpsSupportTicketMessage[] {
  return detail.messages
    .filter((message) => message.kind === "event")
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Thread messages including events, plus the auto-confirmation stamp. Oldest first. */
export function opsSupportThread(
  detail: Pick<OpsSupportTicketDetail, "messages" | "confirmationSentAt">,
): OpsSupportThreadEntry[] {
  const entries: OpsSupportThreadEntry[] = detail.messages.map((message) => ({
    type: "message",
    at: message.createdAt,
    message,
  }));
  if (detail.confirmationSentAt) {
    entries.push({ type: "confirmation", at: detail.confirmationSentAt });
  }
  return entries.sort((a, b) => {
    const time = a.at.localeCompare(b.at);
    if (time !== 0) return time;
    if (a.type === b.type) return 0;
    return a.type === "message" ? -1 : 1;
  });
}
