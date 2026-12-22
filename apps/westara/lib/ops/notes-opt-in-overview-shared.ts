/**
 * Notes opt-in overview math. No emails in list rows.
 * Confirmation stays a real click — this module only counts stored rows.
 */

import {
  EMAIL_NOTES_CONFIRM_METHODS,
  EMAIL_NOTES_CONSENT_VERSION,
  EMAIL_NOTES_CONSENT_VERSION_V1,
  type EmailNotesConfirmMethod,
  type EmailNotesConsentSource,
  type EmailNotesConsentStatus,
} from "@/lib/captain/comms/email-notes-consent-shared";

export const NOTES_OPT_IN_PAGE_SIZE = 25;

export const NOTES_OPT_IN_WITHDRAWAL_LIMIT = 50;

export const NOTES_OPT_IN_TREND_WEEKS = 12;

export const NOTES_OPT_IN_LIST_STATUSES = [
  "confirmed",
  "pending",
  "withdrawn",
] as const;

export type NotesOptInListStatus = (typeof NOTES_OPT_IN_LIST_STATUSES)[number];

export type NotesWithdrawalChannel = "profile" | "unsubscribe";

export type NotesOptInRow = {
  userId: string;
  status: EmailNotesConsentStatus;
  consentVersion: string;
  confirmMethod: EmailNotesConfirmMethod | null;
  source: EmailNotesConsentSource | null;
  optedInAt: string | null;
  confirmedAt: string | null;
  withdrawnAt: string | null;
  policyVersion: string | null;
};

export type NotesOptInListItem = NotesOptInRow;

export type NotesOptInWeekPoint = {
  weekStart: string;
  confirmed: number;
  pending: number;
  withdrawn: number;
};

export type NotesOptInBreakdown = {
  key: string;
  count: number;
};

export type NotesOptInTotals = {
  confirmed: number;
  pending: number;
  withdrawn: number;
};

export type NotesOptInWithdrawal = {
  userId: string;
  withdrawnAt: string;
  channel: NotesWithdrawalChannel;
};

export type NotesOptInOverview = {
  totals: NotesOptInTotals;
  trend: NotesOptInWeekPoint[];
  byVersion: NotesOptInBreakdown[];
  byMethod: NotesOptInBreakdown[];
  bySource: NotesOptInBreakdown[];
  withdrawals: NotesOptInWithdrawal[];
  entries: NotesOptInListItem[];
  page: number;
  pageCount: number;
  pageSize: number;
};

export function isNotesOptInListStatus(
  value: string,
): value is NotesOptInListStatus {
  return (NOTES_OPT_IN_LIST_STATUSES as readonly string[]).includes(value);
}

/** Profile covers in-app ticks. Only the unsubscribe link is the other channel. */
export function notesWithdrawalChannel(
  source: string | null | undefined,
): NotesWithdrawalChannel {
  return source === "unsubscribe" ? "unsubscribe" : "profile";
}

export function notesOptInWeekStart(date: Date): Date {
  const day = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const weekday = day.getUTCDay();
  const mondayOffset = (weekday + 6) % 7;
  day.setUTCDate(day.getUTCDate() - mondayOffset);
  return day;
}

function weekKey(date: Date): string {
  return notesOptInWeekStart(date).toISOString();
}

function inWeek(iso: string | null, key: string): boolean {
  if (!iso) return false;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return false;
  return weekKey(parsed) === key;
}

/** SQL LIMIT/OFFSET window. Page is clamped to the last page that has rows. */
export function notesOptInPageWindow(input: {
  page?: number;
  total: number;
  pageSize?: number;
}): {
  page: number;
  pageCount: number;
  pageSize: number;
  offset: number;
  limit: number;
} {
  const pageSize = input.pageSize ?? NOTES_OPT_IN_PAGE_SIZE;
  const total = Math.max(0, input.total);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(input.page ?? 1, 1), pageCount);
  return {
    page,
    pageCount,
    pageSize,
    offset: (page - 1) * pageSize,
    limit: pageSize,
  };
}

/** Twelve UTC weeks ending at the current Monday, plus the exclusive end. */
export function notesOptInTrendWindow(now: Date): {
  start: Date;
  end: Date;
  weeks: NotesOptInWeekPoint[];
} {
  const currentWeek = notesOptInWeekStart(now);
  const start = new Date(currentWeek.getTime());
  start.setUTCDate(start.getUTCDate() - (NOTES_OPT_IN_TREND_WEEKS - 1) * 7);
  const end = new Date(currentWeek.getTime());
  end.setUTCDate(end.getUTCDate() + 7);
  const weeks: NotesOptInWeekPoint[] = [];
  for (let i = 0; i < NOTES_OPT_IN_TREND_WEEKS; i += 1) {
    const weekStart = new Date(start.getTime());
    weekStart.setUTCDate(start.getUTCDate() + i * 7);
    weeks.push({
      weekStart: weekStart.toISOString(),
      confirmed: 0,
      pending: 0,
      withdrawn: 0,
    });
  }
  return { start, end, weeks };
}

export function notesOptInTotalsFromCounts(
  rows: readonly { status: string; count: number }[],
): NotesOptInTotals {
  const totals: NotesOptInTotals = {
    confirmed: 0,
    pending: 0,
    withdrawn: 0,
  };
  for (const row of rows) {
    if (row.status === "confirmed") totals.confirmed += row.count;
    else if (row.status === "pending") totals.pending += row.count;
    else if (row.status === "withdrawn") totals.withdrawn += row.count;
  }
  return totals;
}

/** Known keys stay in order, including zeros. Other keys follow. */
export function notesOptInBreakdown(
  keys: readonly string[],
  rows: readonly { key: string | null; count: number }[],
): NotesOptInBreakdown[] {
  const map = new Map<string, number>();
  for (const key of keys) map.set(key, 0);
  for (const row of rows) {
    if (!row.key) continue;
    map.set(row.key, (map.get(row.key) ?? 0) + row.count);
  }
  return [...map.entries()].map(([key, count]) => ({ key, count }));
}

export function notesOptInAddWeekCounts(
  weeks: readonly NotesOptInWeekPoint[],
  field: "confirmed" | "pending" | "withdrawn",
  rows: readonly { week: string; count: number }[],
): NotesOptInWeekPoint[] {
  const next = weeks.map((week) => ({ ...week }));
  const index = new Map(next.map((week) => [week.weekStart, week]));
  for (const row of rows) {
    const point = index.get(row.week);
    if (!point) continue;
    point[field] += row.count;
  }
  return next;
}

function emptyCounts(
  keys: readonly string[],
  extra: readonly string[] = [],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const key of keys) map.set(key, 0);
  for (const key of extra) {
    if (!map.has(key)) map.set(key, 0);
  }
  return map;
}

function toBreakdown(map: Map<string, number>): NotesOptInBreakdown[] {
  return [...map.entries()].map(([key, count]) => ({ key, count }));
}

export function aggregateNotesOptIn(input: {
  rows: readonly NotesOptInRow[];
  now?: Date;
  page?: number;
  pageSize?: number;
  status?: NotesOptInListStatus | "";
}): NotesOptInOverview {
  const now = input.now ?? new Date();
  const pageSize = input.pageSize ?? NOTES_OPT_IN_PAGE_SIZE;
  const status = input.status ?? "";

  const totals: NotesOptInTotals = {
    confirmed: 0,
    pending: 0,
    withdrawn: 0,
  };

  const versionKeys = [
    EMAIL_NOTES_CONSENT_VERSION_V1,
    EMAIL_NOTES_CONSENT_VERSION,
  ];
  const byVersion = emptyCounts(versionKeys);
  const byMethod = emptyCounts(EMAIL_NOTES_CONFIRM_METHODS);
  const bySource = emptyCounts(["signup", "onboarding", "profile"]);

  const { weeks: trend } = notesOptInTrendWindow(now);
  for (const row of input.rows) {
    if (row.status === "confirmed") totals.confirmed += 1;
    else if (row.status === "pending") totals.pending += 1;
    else if (row.status === "withdrawn") totals.withdrawn += 1;

    if (row.status !== "none") {
      byVersion.set(
        row.consentVersion,
        (byVersion.get(row.consentVersion) ?? 0) + 1,
      );
    }
    if (row.status === "confirmed" && row.confirmMethod) {
      byMethod.set(
        row.confirmMethod,
        (byMethod.get(row.confirmMethod) ?? 0) + 1,
      );
    }
    if (
      row.source === "signup" ||
      row.source === "onboarding" ||
      row.source === "profile"
    ) {
      bySource.set(row.source, (bySource.get(row.source) ?? 0) + 1);
    }

    for (const point of trend) {
      if (inWeek(row.confirmedAt, point.weekStart)) point.confirmed += 1;
      if (row.status === "pending" && inWeek(row.optedInAt, point.weekStart)) {
        point.pending += 1;
      }
      if (inWeek(row.withdrawnAt, point.weekStart)) point.withdrawn += 1;
    }
  }

  const filtered = input.rows.filter((row) =>
    status ? row.status === status : row.status !== "none",
  );
  const sorted = [...filtered].sort(compareNotesOptInRows);
  const pageWindow = notesOptInPageWindow({
    page: input.page,
    total: sorted.length,
    pageSize,
  });

  const withdrawals = input.rows
    .filter(
      (row): row is NotesOptInRow & { withdrawnAt: string } =>
        row.status === "withdrawn" && Boolean(row.withdrawnAt),
    )
    .sort((a, b) => b.withdrawnAt.localeCompare(a.withdrawnAt))
    .slice(0, NOTES_OPT_IN_WITHDRAWAL_LIMIT)
    .map((row) => ({
      userId: row.userId,
      withdrawnAt: row.withdrawnAt,
      channel: notesWithdrawalChannel(row.source),
    }));

  return {
    totals,
    trend,
    byVersion: toBreakdown(byVersion),
    byMethod: toBreakdown(byMethod),
    bySource: toBreakdown(bySource),
    withdrawals,
    entries: sorted.slice(
      pageWindow.offset,
      pageWindow.offset + pageWindow.limit,
    ),
    page: pageWindow.page,
    pageCount: pageWindow.pageCount,
    pageSize: pageWindow.pageSize,
  };
}

function compareNotesOptInRows(a: NotesOptInRow, b: NotesOptInRow): number {
  const aAt = a.optedInAt ?? "";
  const bAt = b.optedInAt ?? "";
  if (aAt !== bAt) return bAt.localeCompare(aAt);
  return b.userId.localeCompare(a.userId);
}

export type NotesOptInAuditEvent = {
  at: string;
  action: string;
  status: string | null;
  source: string | null;
  consentVersion: string | null;
  confirmMethod: string | null;
};

/** Detail sheet only. The list payload never includes email or the sentence. */
export type NotesOptInDetailView = NotesOptInRow & {
  email: string | null;
  checkboxText: string | null;
  audit: NotesOptInAuditEvent[];
};

/** Keep the audit payload to the proof fields. Drop ip, user agent, tokens. */
export function notesAuditEventFromMetadata(input: {
  at: string;
  action: string;
  metadata: unknown;
}): NotesOptInAuditEvent {
  const record =
    input.metadata && typeof input.metadata === "object"
      ? (input.metadata as Record<string, unknown>)
      : {};
  const read = (key: string): string | null => {
    const value = record[key];
    return typeof value === "string" && value.trim() ? value : null;
  };
  return {
    at: input.at,
    action: input.action,
    status: read("status"),
    source: read("source"),
    consentVersion: read("consentVersion"),
    confirmMethod: read("confirmMethod"),
  };
}
