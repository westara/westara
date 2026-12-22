import "server-only";

import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type CaptainDb, withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { householdBilling, households, userFeedback } from "@/lib/db/schema";
import {
  FEEDBACK_SLA_NEW_HOURS,
  FEEDBACK_SLA_OPEN_DAYS,
  OPS_FEEDBACK_NEGATIVE_SENTIMENTS,
  type OpsFeedbackDetail,
  type OpsFeedbackListItem,
  type OpsFeedbackSlaSummary,
  type OpsFeedbackStatus,
  type OpsTenantFeedbackSnippet,
  opsFeedbackPriority,
  resolveFeedbackResolvedFields,
} from "@/lib/ops/feedback-inbox-shared";
import {
  feedbackOpsListPreview,
  feedbackReplyIsInCooldown,
  mergeIncomingReplyStamps,
  removeExactNoteLine,
} from "@/lib/ops/feedback-ops-care-shared";
import {
  buildFeedbackMarkedAnsweredLine,
  deriveOpsFeedbackReplyStatus,
  FEEDBACK_ANSWERED_NOTE_SQL_PATTERN,
  feedbackNoteLooksAnswered,
  isFeedbackDeletionSoon,
  type OpsFeedbackReplyCounts,
  type OpsFeedbackReplyStatus,
  parseFeedbackAnswerProof,
} from "@/lib/ops/feedback-reply-queue-shared";
import { insertOperatorAudit } from "@/lib/ops/operator-audit";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const resolvedByUsers = alias(users, "resolved_by_users");

function escapeIlikePattern(q: string): string {
  return `%${q.replace(/%/g, "\\%").replace(/_/g, "\\_")}%`;
}

export type OpsFeedbackSearchInput = {
  q?: string;
  status?: OpsFeedbackStatus;
  topic?: string;
  sentiment?: string;
  negativeOnly?: boolean;
  hasScreenshot?: boolean;
  from?: Date;
  to?: Date;
  limit?: number;
  replyWish?: "yes" | "no";
  replyStatus?: OpsFeedbackReplyStatus;
  plan?: string;
  pagePath?: string;
};

function feedbackAnsweredSql() {
  return sql`coalesce(${userFeedback.internalNote}, '') ~ ${FEEDBACK_ANSWERED_NOTE_SQL_PATTERN}`;
}

function planIdSql() {
  return sql<string | null>`(
    select ${householdBilling.planId}
    from ${householdBilling}
    where ${householdBilling.householdId} = coalesce(
      (select ${households.id} from ${households}
        where ${households.ownerId} = ${userFeedback.userId}
        limit 1),
      (select hm.household_id from household_members hm
        where hm.user_id = ${userFeedback.userId}
        limit 1)
    )
    limit 1
  )`;
}

function mapListRow(row: {
  id: string;
  createdAt: Date;
  topic: string;
  sentiment: string;
  status: string;
  body: string;
  pageUrl: string | null;
  userId: string;
  userEmail: string | null;
  householdId: string | null;
  householdName: string | null;
  replyRequested: boolean | null;
  planId: string | null;
  internalNote: string | null;
}): OpsFeedbackListItem {
  const replyRequested = row.replyRequested === true;
  const createdAt = row.createdAt.toISOString();
  const proof = parseFeedbackAnswerProof(row.internalNote);
  return {
    id: row.id,
    createdAt,
    topic: row.topic as OpsFeedbackListItem["topic"],
    sentiment: row.sentiment as OpsFeedbackListItem["sentiment"],
    status: row.status as OpsFeedbackListItem["status"],
    bodyPreview: feedbackOpsListPreview(row.body),
    pageUrl: row.pageUrl,
    hasScreenshot: false,
    userId: row.userId,
    userEmail: row.userEmail,
    householdId: row.householdId,
    householdName: row.householdName,
    replyRequested,
    priority: opsFeedbackPriority(replyRequested),
    planId: row.planId,
    replyStatus: deriveOpsFeedbackReplyStatus({
      replyRequested,
      answeredAt: proof.answeredAt,
    }),
    answeredAt: proof.answeredAt,
    answeredByUserId: proof.answeredByUserId,
    deletionSoon: isFeedbackDeletionSoon(createdAt),
  };
}

function mapDetailRow(row: {
  id: string;
  createdAt: Date;
  topic: string;
  sentiment: string;
  status: string;
  body: string;
  pageUrl: string | null;
  internalNote: string | null;
  resolvedAt: Date | null;
  resolvedBy: string | null;
  resolvedByEmail: string | null;
  userId: string;
  userEmail: string | null;
  householdId: string | null;
  householdName: string | null;
  replyRequested: boolean | null;
  planId: string | null;
  answeredByEmail: string | null;
}): OpsFeedbackDetail {
  const listItem = mapListRow(row);
  return {
    ...listItem,
    body: row.body,
    screenshotDataUrl: null,
    internalNote: row.internalNote,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolvedByUserId: row.resolvedBy,
    resolvedByEmail: row.resolvedByEmail,
    answeredByEmail: row.answeredByEmail,
    householdId: null,
    householdName: null,
  };
}

/**
 * Global open-queue SLA counters (ignores list filters).
 * Metadata only — no body/screenshot content.
 */
export async function getOpsFeedbackSlaSummary(): Promise<OpsFeedbackSlaSummary> {
  return withServiceDb(async (db) => {
    const now = new Date();
    const newCutoff = new Date(
      now.getTime() - FEEDBACK_SLA_NEW_HOURS * 3_600_000,
    );
    const openCutoff = new Date(
      now.getTime() - FEEDBACK_SLA_OPEN_DAYS * 86_400_000,
    );

    const [statusRows, newStaleRows, openStaleRows] = await Promise.all([
      db
        .select({
          status: userFeedback.status,
          value: count(),
        })
        .from(userFeedback)
        .groupBy(userFeedback.status),
      db
        .select({ value: count() })
        .from(userFeedback)
        .where(
          and(
            eq(userFeedback.status, "new"),
            lte(userFeedback.createdAt, newCutoff),
          ),
        ),
      db
        .select({ value: count() })
        .from(userFeedback)
        .where(
          and(
            inArray(userFeedback.status, ["new", "triaged"]),
            lte(userFeedback.createdAt, openCutoff),
          ),
        ),
    ]);

    let newCount = 0;
    let openCount = 0;
    for (const row of statusRows) {
      const n = Number(row.value);
      if (row.status === "new") newCount = n;
      if (row.status === "new" || row.status === "triaged") openCount += n;
    }

    return {
      newCount,
      openCount,
      newOlderThan48h: Number(newStaleRows[0]?.value ?? 0),
      openOlderThan7d: Number(openStaleRows[0]?.value ?? 0),
    };
  });
}

/**
 * Cross-tenant user feedback inbox — volunteered support content only.
 * Bypasses RLS via service connection; never selects holdings or budget rows.
 */
export async function searchOpsFeedback(
  input: OpsFeedbackSearchInput,
): Promise<OpsFeedbackListItem[]> {
  const limit = Math.min(MAX_LIMIT, Math.max(1, input.limit ?? DEFAULT_LIMIT));

  return withServiceDb(async (db) => {
    const conditions = [];

    const q = input.q?.trim();
    if (q) {
      conditions.push(ilike(userFeedback.body, escapeIlikePattern(q)));
    }

    if (input.replyWish === "yes") {
      conditions.push(eq(userFeedback.replyRequested, true));
    } else if (input.replyWish === "no") {
      const noWish = or(
        eq(userFeedback.replyRequested, false),
        isNull(userFeedback.replyRequested),
      );
      if (noWish) conditions.push(noWish);
    }

    if (input.replyStatus === "offen") {
      const offen = and(
        eq(userFeedback.replyRequested, true),
        sql`not (${feedbackAnsweredSql()})`,
      );
      if (offen) conditions.push(offen);
    } else if (input.replyStatus === "beantwortet") {
      conditions.push(feedbackAnsweredSql());
    } else if (input.replyStatus === "keine") {
      const keine = and(
        or(
          eq(userFeedback.replyRequested, false),
          isNull(userFeedback.replyRequested),
        ),
        sql`not (${feedbackAnsweredSql()})`,
      );
      if (keine) conditions.push(keine);
    }

    if (input.plan) {
      conditions.push(sql`${planIdSql()} = ${input.plan}`);
    }

    const pagePath = input.pagePath?.trim();
    if (pagePath) {
      conditions.push(
        ilike(userFeedback.pageUrl, escapeIlikePattern(pagePath)),
      );
    }

    if (input.status) {
      conditions.push(eq(userFeedback.status, input.status));
    }

    if (input.topic) {
      conditions.push(eq(userFeedback.topic, input.topic));
    }

    if (input.sentiment) {
      conditions.push(eq(userFeedback.sentiment, input.sentiment));
    } else if (input.negativeOnly) {
      conditions.push(
        inArray(userFeedback.sentiment, [...OPS_FEEDBACK_NEGATIVE_SENTIMENTS]),
      );
    }

    if (input.hasScreenshot) {
      conditions.push(sql`${userFeedback.screenshotData} is not null`);
    }

    if (input.from) {
      conditions.push(gte(userFeedback.createdAt, input.from));
    }

    if (input.to) {
      conditions.push(lte(userFeedback.createdAt, input.to));
    }

    const rows = await db
      .select({
        id: userFeedback.id,
        createdAt: userFeedback.createdAt,
        topic: userFeedback.topic,
        sentiment: userFeedback.sentiment,
        status: userFeedback.status,
        body: userFeedback.body,
        pageUrl: userFeedback.pageUrl,
        userId: userFeedback.userId,
        userEmail: sql<string | null>`null`,
        householdId: sql<string | null>`null`,
        householdName: sql<string | null>`null`,
        replyRequested: userFeedback.replyRequested,
        planId: planIdSql().as("plan_id"),
        internalNote: userFeedback.internalNote,
      })
      .from(userFeedback)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(
        sql`case when ${userFeedback.replyRequested} is true and not (${feedbackAnsweredSql()}) then 0 else 1 end`,
        sql`case when ${userFeedback.replyRequested} is true and not (${feedbackAnsweredSql()}) then ${userFeedback.createdAt} end asc nulls last`,
        desc(userFeedback.createdAt),
      )
      .limit(limit);

    return rows.map((row) => ({
      ...mapListRow(row),
      userEmail: null,
      householdId: null,
      householdName: null,
    }));
  });
}

export async function getOpsFeedbackDetail(
  feedbackId: string,
): Promise<OpsFeedbackDetail | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        id: userFeedback.id,
        createdAt: userFeedback.createdAt,
        topic: userFeedback.topic,
        sentiment: userFeedback.sentiment,
        status: userFeedback.status,
        body: userFeedback.body,
        pageUrl: userFeedback.pageUrl,
        internalNote: userFeedback.internalNote,
        resolvedAt: userFeedback.resolvedAt,
        resolvedBy: userFeedback.resolvedBy,
        resolvedByEmail: resolvedByUsers.email,
        userId: userFeedback.userId,
        userEmail: users.email,
        householdId: sql<string | null>`null`,
        householdName: sql<string | null>`null`,
        replyRequested: userFeedback.replyRequested,
        planId: planIdSql().as("plan_id"),
        answeredByEmail: sql<string | null>`null`,
      })
      .from(userFeedback)
      .innerJoin(users, eq(users.id, userFeedback.userId))
      .leftJoin(
        resolvedByUsers,
        eq(resolvedByUsers.id, userFeedback.resolvedBy),
      )
      .where(eq(userFeedback.id, feedbackId))
      .limit(1);

    if (!row) return null;
    const detail = mapDetailRow(row);
    if (!detail.answeredByUserId) return detail;
    const [staff] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, detail.answeredByUserId))
      .limit(1);
    return { ...detail, answeredByEmail: staff?.email ?? null };
  });
}

/** Whole-inbox reply queue counts. Ignores the list filters. */
export async function getOpsFeedbackReplyCounts(): Promise<OpsFeedbackReplyCounts> {
  return withServiceDb(async (db) => {
    const offenWhere = and(
      eq(userFeedback.replyRequested, true),
      sql`not (${feedbackAnsweredSql()})`,
    );
    const keineWhere = and(
      or(
        eq(userFeedback.replyRequested, false),
        isNull(userFeedback.replyRequested),
      ),
      sql`not (${feedbackAnsweredSql()})`,
    );
    const [offen, beantwortet, keine] = await Promise.all([
      db.select({ value: count() }).from(userFeedback).where(offenWhere),
      db
        .select({ value: count() })
        .from(userFeedback)
        .where(feedbackAnsweredSql()),
      db.select({ value: count() }).from(userFeedback).where(keineWhere),
    ]);
    return {
      offen: Number(offen[0]?.value ?? 0),
      beantwortet: Number(beantwortet[0]?.value ?? 0),
      keine: Number(keine[0]?.value ?? 0),
    };
  });
}

function appendInternalNoteLineSql(line: string) {
  return sql`CASE
    WHEN ${userFeedback.internalNote} IS NULL
      OR btrim(${userFeedback.internalNote}) = '' THEN ${line}
    WHEN position(${line} in ${userFeedback.internalNote}) > 0
      THEN ${userFeedback.internalNote}
    ELSE ${userFeedback.internalNote} || ${"\n"} || ${line}
  END`;
}

async function withFeedbackReplyTicketLock<T>(
  feedbackId: string,
  fn: (tx: CaptainDb) => Promise<T>,
): Promise<T> {
  return withServiceDb(async (db) =>
    db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`ops-feedback-reply:${feedbackId}`}))`,
      );
      return fn(tx);
    }),
  );
}

export async function updateOpsFeedback(
  feedbackId: string,
  actorUserId: string,
  input: {
    status?: OpsFeedbackStatus;
    internalNote?: string | null;
  },
): Promise<OpsFeedbackDetail | null> {
  const found = await withFeedbackReplyTicketLock(feedbackId, async (tx) => {
    const [existing] = await tx
      .select({
        id: userFeedback.id,
        status: userFeedback.status,
        internalNote: userFeedback.internalNote,
      })
      .from(userFeedback)
      .where(eq(userFeedback.id, feedbackId))
      .limit(1);

    if (!existing) return false;

    const patch: {
      status?: OpsFeedbackStatus;
      internalNote?: string | null;
      resolvedAt?: Date | null;
      resolvedBy?: string | null;
    } = {};

    if (input.internalNote !== undefined) {
      patch.internalNote =
        mergeIncomingReplyStamps(
          input.internalNote ?? "",
          existing.internalNote,
        ) || null;
    }

    if (input.status !== undefined && input.status !== existing.status) {
      patch.status = input.status;
      const resolved = resolveFeedbackResolvedFields({
        nextStatus: input.status,
        actorUserId,
      });
      patch.resolvedAt = resolved.resolvedAt;
      patch.resolvedBy = resolved.resolvedBy;
    }

    if (Object.keys(patch).length === 0) return true;

    await tx
      .update(userFeedback)
      .set(patch)
      .where(eq(userFeedback.id, feedbackId));
    return true;
  });

  if (!found) return null;
  return getOpsFeedbackDetail(feedbackId);
}

/** Hard-delete one captain message. Alert deliveries cascade in Postgres. */
export async function deleteOpsFeedback(feedbackId: string): Promise<{
  id: string;
  userId: string;
  topic: string;
} | null> {
  const [row] = await withServiceDb((db) =>
    db.delete(userFeedback).where(eq(userFeedback.id, feedbackId)).returning({
      id: userFeedback.id,
      userId: userFeedback.userId,
      topic: userFeedback.topic,
    }),
  );
  return row ?? null;
}

/**
 * Mark a ticket answered. The proof is a note line, so a later triage save
 * can keep it. A second mark does not add another line.
 */
export async function markOpsFeedbackAnswered(
  feedbackId: string,
  actorUserId: string,
  internalNote?: string | null,
): Promise<{ detail: OpsFeedbackDetail; alreadyAnswered: boolean } | null> {
  const outcome = await withFeedbackReplyTicketLock(feedbackId, async (tx) => {
    const [existing] = await tx
      .select({
        id: userFeedback.id,
        internalNote: userFeedback.internalNote,
        userId: userFeedback.userId,
      })
      .from(userFeedback)
      .where(eq(userFeedback.id, feedbackId))
      .limit(1);
    if (!existing) return null;

    const alreadyAnswered = feedbackNoteLooksAnswered(existing.internalNote);
    let note =
      internalNote === undefined
        ? (existing.internalNote ?? "")
        : mergeIncomingReplyStamps(internalNote ?? "", existing.internalNote);
    if (!feedbackNoteLooksAnswered(note)) {
      const line = buildFeedbackMarkedAnsweredLine({ actorUserId });
      note = note.trim() ? `${note.trim()}\n${line}` : line;
    }
    const next = note.trim();
    const current = (existing.internalNote ?? "").trim();
    if (next !== current) {
      await tx
        .update(userFeedback)
        .set({ internalNote: next || null })
        .where(eq(userFeedback.id, feedbackId));
    }
    await insertOperatorAudit(tx, {
      actorUserId,
      action: "ops.feedback_marked_answered",
      entityType: "user",
      entityId: existing.userId,
      metadata: {
        feedbackId,
        alreadyAnswered,
        noteUpdated: internalNote !== undefined,
      },
    });
    return { alreadyAnswered };
  });

  if (!outcome) return null;
  const detail = await getOpsFeedbackDetail(feedbackId);
  if (!detail) return null;
  return { detail, alreadyAnswered: outcome.alreadyAnswered };
}

export type ClaimOpsFeedbackReplySlotResult =
  | { ok: true; entry: OpsFeedbackDetail }
  | { ok: false; status: 404 | 409; entry?: OpsFeedbackDetail };

/**
 * Serialize senders on one ticket and persist the Sent stamp before Resend.
 * A second tab then sees cooldown and does not send.
 */
export async function claimOpsFeedbackReplySlot(
  feedbackId: string,
  stamp: string,
): Promise<ClaimOpsFeedbackReplySlotResult> {
  const trimmed = stamp.trim();
  if (!trimmed) {
    return { ok: false, status: 404 };
  }

  const outcome = await withFeedbackReplyTicketLock(feedbackId, async (tx) => {
    const [row] = await tx
      .select({
        id: userFeedback.id,
        internalNote: userFeedback.internalNote,
      })
      .from(userFeedback)
      .where(eq(userFeedback.id, feedbackId))
      .limit(1);

    if (!row) return "missing" as const;
    if (feedbackReplyIsInCooldown(row.internalNote)) {
      return "cooldown" as const;
    }

    await tx
      .update(userFeedback)
      .set({ internalNote: appendInternalNoteLineSql(trimmed) })
      .where(eq(userFeedback.id, feedbackId));
    return "claimed" as const;
  });

  const entry = await getOpsFeedbackDetail(feedbackId);
  if (outcome === "missing" || !entry) {
    return { ok: false, status: 404 };
  }
  if (outcome === "cooldown") {
    return { ok: false, status: 409, entry };
  }
  return { ok: true, entry };
}

/** Undo a reply claim when Resend fails so the operator can retry immediately. */
export async function revertOpsFeedbackInternalNoteLine(
  feedbackId: string,
  line: string,
): Promise<void> {
  const trimmed = line.trim();
  if (!trimmed) return;

  await withFeedbackReplyTicketLock(feedbackId, async (tx) => {
    const [row] = await tx
      .select({ internalNote: userFeedback.internalNote })
      .from(userFeedback)
      .where(eq(userFeedback.id, feedbackId))
      .limit(1);
    if (!row) return;

    const next = removeExactNoteLine(row.internalNote, trimmed);
    const current = (row.internalNote ?? "").trim();
    if (next === current) return;

    await tx
      .update(userFeedback)
      .set({ internalNote: next || null })
      .where(eq(userFeedback.id, feedbackId));
  });
}

/** Recent in-app feedback from household members — metadata snippets only. */
export async function getHouseholdRecentFeedback(
  memberUserIds: string[],
  limit = 3,
): Promise<OpsTenantFeedbackSnippet[]> {
  if (memberUserIds.length === 0) return [];

  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        id: userFeedback.id,
        createdAt: userFeedback.createdAt,
        topic: userFeedback.topic,
        sentiment: userFeedback.sentiment,
        status: userFeedback.status,
        body: userFeedback.body,
        userEmail: users.email,
        replyRequested: userFeedback.replyRequested,
      })
      .from(userFeedback)
      .innerJoin(users, eq(users.id, userFeedback.userId))
      .where(inArray(userFeedback.userId, memberUserIds))
      .orderBy(desc(userFeedback.createdAt))
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      topic: row.topic as OpsTenantFeedbackSnippet["topic"],
      sentiment: row.sentiment as OpsTenantFeedbackSnippet["sentiment"],
      status: row.status as OpsTenantFeedbackSnippet["status"],
      bodyPreview: feedbackOpsListPreview(row.body, 80),
      userEmail: row.userEmail,
      replyRequested: row.replyRequested === true,
      priority: opsFeedbackPriority(row.replyRequested),
    }));
  });
}
