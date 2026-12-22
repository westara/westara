import "server-only";

import {
  type AnyColumn,
  and,
  asc,
  count,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  ne,
  type SQL,
  sql,
} from "drizzle-orm";

import { EMAIL_NOTES_AUDIT_ACTIONS } from "@/lib/captain/comms/email-notes-audit";
import {
  EMAIL_NOTES_CHANNEL,
  EMAIL_NOTES_CONFIRM_METHODS,
  EMAIL_NOTES_CONSENT_VERSION,
  EMAIL_NOTES_CONSENT_VERSION_V1,
  isEmailNotesConfirmMethod,
  isEmailNotesConsentSource,
  isEmailNotesConsentStatus,
} from "@/lib/captain/comms/email-notes-consent-shared";
import { type CaptainDb, withOwnerDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { auditLog, emailConsent } from "@/lib/db/schema";
import {
  isNotesOptInListStatus,
  NOTES_OPT_IN_WITHDRAWAL_LIMIT,
  type NotesOptInDetailView,
  type NotesOptInListStatus,
  type NotesOptInOverview,
  type NotesOptInRow,
  notesAuditEventFromMetadata,
  notesOptInAddWeekCounts,
  notesOptInBreakdown,
  notesOptInPageWindow,
  notesOptInTotalsFromCounts,
  notesOptInTrendWindow,
  notesOptInWeekStart,
  notesWithdrawalChannel,
} from "@/lib/ops/notes-opt-in-overview-shared";

const NOTE_AUDIT_ACTIONS = Object.values(EMAIL_NOTES_AUDIT_ACTIONS);

export type NotesOptInDetail = NotesOptInDetailView;

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toRow(input: {
  userId: string;
  status: string;
  consentVersion: string;
  confirmMethod: string | null;
  source: string | null;
  optedInAt: Date | null;
  confirmedAt: Date | null;
  withdrawnAt: Date | null;
  policyVersion: string | null;
}): NotesOptInRow {
  return {
    userId: input.userId,
    status: isEmailNotesConsentStatus(input.status) ? input.status : "none",
    consentVersion: input.consentVersion,
    confirmMethod: isEmailNotesConfirmMethod(input.confirmMethod)
      ? input.confirmMethod
      : null,
    source: isEmailNotesConsentSource(input.source) ? input.source : null,
    optedInAt: iso(input.optedInAt),
    confirmedAt: iso(input.confirmedAt),
    withdrawnAt: iso(input.withdrawnAt),
    policyVersion: input.policyVersion,
  };
}

function asCount(value: unknown): number {
  const countValue = Number(value ?? 0);
  return Number.isFinite(countValue) ? countValue : 0;
}

/** Monday 00:00 UTC, matching notesOptInWeekStart. date_trunc('week') is Monday. */
function utcWeek(column: AnyColumn) {
  return sql<string>`date_trunc('week', ${column} AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`;
}

function weekIso(value: unknown): string | null {
  const parsed =
    value instanceof Date
      ? value
      : typeof value === "string" && value.trim()
        ? new Date(value)
        : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return null;
  return notesOptInWeekStart(parsed).toISOString();
}

async function weekCounts(
  db: CaptainDb,
  column: AnyColumn,
  where: SQL | undefined,
): Promise<{ week: string; count: number }[]> {
  const week = utcWeek(column);
  const rows = await db
    .select({ week, n: count() })
    .from(emailConsent)
    .where(where)
    .groupBy(week);
  return rows.flatMap((row) => {
    const weekStart = weekIso(row.week);
    if (!weekStart) return [];
    return [{ week: weekStart, count: asCount(row.n) }];
  });
}

export async function getNotesOptInOverview(input: {
  page?: number;
  status?: string | null;
  now?: Date;
}): Promise<NotesOptInOverview> {
  const status: NotesOptInListStatus | "" =
    input.status && isNotesOptInListStatus(input.status) ? input.status : "";
  const now = input.now ?? new Date();
  const trendWindow = notesOptInTrendWindow(now);
  const channel = eq(emailConsent.channel, EMAIL_NOTES_CHANNEL);
  const entryWhere = status
    ? and(channel, eq(emailConsent.status, status))
    : and(channel, ne(emailConsent.status, "none"));

  return withOwnerDb(async (db) => {
    const statusCounts = await db
      .select({ status: emailConsent.status, n: count() })
      .from(emailConsent)
      .where(channel)
      .groupBy(emailConsent.status);

    const versionCounts = await db
      .select({ key: emailConsent.consentVersion, n: count() })
      .from(emailConsent)
      .where(and(channel, ne(emailConsent.status, "none")))
      .groupBy(emailConsent.consentVersion);

    const methodCounts = await db
      .select({ key: emailConsent.confirmMethod, n: count() })
      .from(emailConsent)
      .where(
        and(
          channel,
          eq(emailConsent.status, "confirmed"),
          isNotNull(emailConsent.confirmMethod),
        ),
      )
      .groupBy(emailConsent.confirmMethod);

    const sourceCounts = await db
      .select({ key: emailConsent.source, n: count() })
      .from(emailConsent)
      .where(
        and(
          channel,
          inArray(emailConsent.source, ["signup", "onboarding", "profile"]),
        ),
      )
      .groupBy(emailConsent.source);

    const confirmedWeeks = await weekCounts(
      db,
      emailConsent.confirmedAt,
      and(
        channel,
        gte(emailConsent.confirmedAt, trendWindow.start),
        lt(emailConsent.confirmedAt, trendWindow.end),
      ),
    );
    const pendingWeeks = await weekCounts(
      db,
      emailConsent.optedInAt,
      and(
        channel,
        eq(emailConsent.status, "pending"),
        gte(emailConsent.optedInAt, trendWindow.start),
        lt(emailConsent.optedInAt, trendWindow.end),
      ),
    );
    const withdrawnWeeks = await weekCounts(
      db,
      emailConsent.withdrawnAt,
      and(
        channel,
        gte(emailConsent.withdrawnAt, trendWindow.start),
        lt(emailConsent.withdrawnAt, trendWindow.end),
      ),
    );

    const [counted] = await db
      .select({ n: count() })
      .from(emailConsent)
      .where(entryWhere);
    const page = notesOptInPageWindow({
      page: input.page,
      total: asCount(counted?.n),
    });

    const entryRows = await db
      .select({
        userId: emailConsent.userId,
        status: emailConsent.status,
        consentVersion: emailConsent.consentVersion,
        confirmMethod: emailConsent.confirmMethod,
        source: emailConsent.source,
        optedInAt: emailConsent.optedInAt,
        confirmedAt: emailConsent.confirmedAt,
        withdrawnAt: emailConsent.withdrawnAt,
        policyVersion: emailConsent.policyVersion,
      })
      .from(emailConsent)
      .where(entryWhere)
      .orderBy(
        sql`${emailConsent.optedInAt} desc nulls last`,
        sql`${emailConsent.userId} desc nulls last`,
      )
      .limit(page.limit)
      .offset(page.offset);

    const withdrawalRows = await db
      .select({
        userId: emailConsent.userId,
        withdrawnAt: emailConsent.withdrawnAt,
        source: emailConsent.source,
      })
      .from(emailConsent)
      .where(
        and(
          channel,
          eq(emailConsent.status, "withdrawn"),
          isNotNull(emailConsent.withdrawnAt),
        ),
      )
      .orderBy(sql`${emailConsent.withdrawnAt} desc nulls last`)
      .limit(NOTES_OPT_IN_WITHDRAWAL_LIMIT);

    const trend = notesOptInAddWeekCounts(
      notesOptInAddWeekCounts(
        notesOptInAddWeekCounts(trendWindow.weeks, "confirmed", confirmedWeeks),
        "pending",
        pendingWeeks,
      ),
      "withdrawn",
      withdrawnWeeks,
    );

    return {
      totals: notesOptInTotalsFromCounts(
        statusCounts.map((row) => ({
          status: row.status,
          count: asCount(row.n),
        })),
      ),
      trend,
      byVersion: notesOptInBreakdown(
        [EMAIL_NOTES_CONSENT_VERSION_V1, EMAIL_NOTES_CONSENT_VERSION],
        versionCounts.map((row) => ({ key: row.key, count: asCount(row.n) })),
      ),
      byMethod: notesOptInBreakdown(
        EMAIL_NOTES_CONFIRM_METHODS,
        methodCounts.map((row) => ({ key: row.key, count: asCount(row.n) })),
      ),
      bySource: notesOptInBreakdown(
        ["signup", "onboarding", "profile"],
        sourceCounts.map((row) => ({ key: row.key, count: asCount(row.n) })),
      ),
      withdrawals: withdrawalRows.flatMap((row) => {
        if (!row.userId || !row.withdrawnAt) return [];
        return [
          {
            userId: row.userId,
            withdrawnAt: row.withdrawnAt.toISOString(),
            channel: notesWithdrawalChannel(row.source),
          },
        ];
      }),
      entries: entryRows.flatMap((row) =>
        row.userId ? [toRow({ ...row, userId: row.userId })] : [],
      ),
      page: page.page,
      pageCount: page.pageCount,
      pageSize: page.pageSize,
    };
  });
}

export async function getNotesOptInDetail(
  userId: string,
): Promise<NotesOptInDetail | null> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        userId: emailConsent.userId,
        status: emailConsent.status,
        consentVersion: emailConsent.consentVersion,
        confirmMethod: emailConsent.confirmMethod,
        source: emailConsent.source,
        optedInAt: emailConsent.optedInAt,
        confirmedAt: emailConsent.confirmedAt,
        withdrawnAt: emailConsent.withdrawnAt,
        policyVersion: emailConsent.policyVersion,
        checkboxText: emailConsent.checkboxText,
        email: users.email,
      })
      .from(emailConsent)
      .innerJoin(users, eq(users.id, emailConsent.userId))
      .where(
        and(
          eq(emailConsent.userId, userId),
          eq(emailConsent.channel, EMAIL_NOTES_CHANNEL),
        ),
      )
      .limit(1);

    // Inner join requires a user. The column is nullable after account delete.
    if (!row?.userId) return null;
    const userIdOnRow = row.userId;

    const auditRows = await db
      .select({
        createdAt: auditLog.createdAt,
        action: auditLog.action,
        metadata: auditLog.metadata,
      })
      .from(auditLog)
      .where(
        and(
          // user_id is indexed with action. entity_id is not.
          eq(auditLog.userId, userId),
          inArray(auditLog.action, NOTE_AUDIT_ACTIONS),
        ),
      )
      .orderBy(asc(auditLog.createdAt));

    return {
      ...toRow({ ...row, userId: userIdOnRow }),
      email: row.email,
      checkboxText: row.checkboxText,
      audit: auditRows.map((event) =>
        notesAuditEventFromMetadata({
          at: event.createdAt.toISOString(),
          action: event.action,
          metadata: event.metadata,
        }),
      ),
    };
  });
}
