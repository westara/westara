import "server-only";

import { and, asc, desc, eq, ilike, inArray, or } from "drizzle-orm";

import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  supportTicketMessages,
  supportTickets,
} from "@/lib/db/support-tickets-schema";
import {
  OPS_SUPPORT_QUEUE_FETCH_LIMIT,
  type OpsSupportDigestCounts,
  type OpsSupportQueuePayload,
  type OpsSupportQueueTicket,
  opsSupportPreview,
  opsSupportSearchPattern,
  opsSupportSeverity,
  summarizeOpsSupportDigest,
} from "@/lib/ops/ops-support-queue-shared";
import {
  isOpsSupportRef,
  type OpsSupportTicketDetail,
  type OpsSupportTicketMessage,
  type OpsSupportTriageInput,
  opsSupportTriagePlan,
} from "@/lib/ops/ops-support-ticket-shared";
import { opsSupportPurgeAfter } from "@/lib/ops/ops-support-waiting-shared";

type SupportDb = Parameters<Parameters<typeof withServiceDb>[0]>[0];

type QueueRow = {
  id: string;
  ref: string;
  status: string;
  severity: string | null;
  category: string;
  subject: string;
  email: string;
  name: string | null;
  planHint: string | null;
  createdAt: Date;
  lastActivityAt: Date;
  slaDueAt: Date;
  firstReplyAt: Date | null;
};

const QUEUE_COLUMNS = {
  id: supportTickets.id,
  ref: supportTickets.ref,
  status: supportTickets.status,
  severity: supportTickets.severity,
  category: supportTickets.category,
  subject: supportTickets.subject,
  email: supportTickets.email,
  name: supportTickets.name,
  planHint: supportTickets.planHint,
  createdAt: supportTickets.createdAt,
  lastActivityAt: supportTickets.lastActivityAt,
  slaDueAt: supportTickets.slaDueAt,
  firstReplyAt: supportTickets.firstReplyAt,
};

/** First inbound line per ticket. Later inbound rows are ignored. */
async function loadInboundPreviews(
  db: SupportDb,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const previews = new Map<string, string>();
  if (ids.length === 0) return previews;
  const messages = await db
    .select({
      ticketId: supportTicketMessages.ticketId,
      bodyText: supportTicketMessages.bodyText,
    })
    .from(supportTicketMessages)
    .where(
      and(
        inArray(supportTicketMessages.ticketId, ids),
        eq(supportTicketMessages.kind, "inbound"),
      ),
    )
    .orderBy(asc(supportTicketMessages.createdAt));
  for (const message of messages) {
    if (!previews.has(message.ticketId)) {
      previews.set(message.ticketId, opsSupportPreview(message.bodyText));
    }
  }
  return previews;
}

function toQueueTicket(row: QueueRow, preview: string): OpsSupportQueueTicket {
  return {
    ref: row.ref,
    status: row.status,
    severity: opsSupportSeverity(row.severity),
    category: row.category,
    subject: row.subject,
    email: row.email,
    name: row.name,
    planHint: row.planHint,
    createdAt: row.createdAt.toISOString(),
    lastActivityAt: row.lastActivityAt.toISOString(),
    slaDueAt: row.slaDueAt.toISOString(),
    firstReplyAt: row.firstReplyAt ? row.firstReplyAt.toISOString() : null,
    preview,
  };
}

/**
 * Open and waiting Hilfe & Kontakt tickets for the Ops queue.
 * Unanswered rows come first (Postgres ASC nulls first), then the soonest SLA.
 */
export async function listOpsSupportQueue(): Promise<OpsSupportQueuePayload> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select(QUEUE_COLUMNS)
      .from(supportTickets)
      .where(inArray(supportTickets.status, ["open", "waiting"]))
      .orderBy(
        asc(supportTickets.firstReplyAt),
        asc(supportTickets.slaDueAt),
        asc(supportTickets.createdAt),
      )
      .limit(OPS_SUPPORT_QUEUE_FETCH_LIMIT + 1);

    const truncated = rows.length > OPS_SUPPORT_QUEUE_FETCH_LIMIT;
    const page = truncated
      ? rows.slice(0, OPS_SUPPORT_QUEUE_FETCH_LIMIT)
      : rows;
    const previews = await loadInboundPreviews(
      db,
      page.map((row) => row.id),
    );
    return {
      tickets: page.map((row) =>
        toQueueTicket(row, previews.get(row.id) ?? ""),
      ),
      truncated,
    };
  });
}

const HOUSEHOLD_TICKET_LIMIT = 20;
const SEARCH_TICKET_LIMIT = 20;

export type OpsHouseholdSupportTicket = {
  ref: string;
  status: string;
  subject: string;
  category: string;
  createdAt: string;
};

/** Any status. Used when staff search by ref, subject, or email. */
export async function searchOpsSupportTickets(
  rawQuery: string,
): Promise<OpsSupportQueuePayload> {
  const pattern = opsSupportSearchPattern(rawQuery);
  if (!pattern) return { tickets: [], truncated: false };
  return withServiceDb(async (db) => {
    const rows = await db
      .select(QUEUE_COLUMNS)
      .from(supportTickets)
      .where(
        or(
          ilike(supportTickets.ref, pattern),
          ilike(supportTickets.subject, pattern),
          ilike(supportTickets.email, pattern),
        ),
      )
      .orderBy(desc(supportTickets.createdAt))
      .limit(SEARCH_TICKET_LIMIT + 1);
    const truncated = rows.length > SEARCH_TICKET_LIMIT;
    const page = truncated ? rows.slice(0, SEARCH_TICKET_LIMIT) : rows;
    const previews = await loadInboundPreviews(
      db,
      page.map((row) => row.id),
    );
    return {
      tickets: page.map((row) =>
        toQueueTicket(row, previews.get(row.id) ?? ""),
      ),
      truncated,
    };
  });
}

/** Newest cases for one household, including closed and spam. */
export async function listHouseholdSupportTickets(
  householdId: string,
): Promise<OpsHouseholdSupportTicket[]> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        ref: supportTickets.ref,
        status: supportTickets.status,
        subject: supportTickets.subject,
        category: supportTickets.category,
        createdAt: supportTickets.createdAt,
      })
      .from(supportTickets)
      .where(eq(supportTickets.householdId, householdId))
      .orderBy(desc(supportTickets.createdAt))
      .limit(HOUSEHOLD_TICKET_LIMIT);
    return rows.map((row) => ({
      ref: row.ref,
      status: row.status,
      subject: row.subject,
      category: row.category,
      createdAt: row.createdAt.toISOString(),
    }));
  });
}

export type OpsSupportTicketLoaded = {
  detail: OpsSupportTicketDetail;
  requesterUserId: string | null;
};

/** Any status, including closed. Null when the ref is unknown. */
export async function getOpsSupportTicket(
  ref: string,
): Promise<OpsSupportTicketLoaded | null> {
  if (!isOpsSupportRef(ref)) return null;
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        id: supportTickets.id,
        ref: supportTickets.ref,
        status: supportTickets.status,
        severity: supportTickets.severity,
        category: supportTickets.category,
        subject: supportTickets.subject,
        email: supportTickets.email,
        name: supportTickets.name,
        planHint: supportTickets.planHint,
        locale: supportTickets.locale,
        householdId: supportTickets.householdId,
        userId: supportTickets.userId,
        createdAt: supportTickets.createdAt,
        slaDueAt: supportTickets.slaDueAt,
        firstReplyAt: supportTickets.firstReplyAt,
        confirmationSentAt: supportTickets.confirmationSentAt,
      })
      .from(supportTickets)
      .where(eq(supportTickets.ref, ref))
      .limit(1);
    if (!row) return null;

    const messages = await db
      .select({
        id: supportTicketMessages.id,
        kind: supportTicketMessages.kind,
        bodyText: supportTicketMessages.bodyText,
        createdAt: supportTicketMessages.createdAt,
        sentAt: supportTicketMessages.sentAt,
        authorName: users.name,
      })
      .from(supportTicketMessages)
      .leftJoin(users, eq(users.id, supportTicketMessages.authorUserId))
      .where(eq(supportTicketMessages.ticketId, row.id))
      .orderBy(
        asc(supportTicketMessages.createdAt),
        asc(supportTicketMessages.id),
      );

    const thread: OpsSupportTicketMessage[] = messages.map((message) => ({
      id: message.id,
      kind: message.kind,
      body: message.bodyText,
      createdAt: message.createdAt.toISOString(),
      sentAt: message.sentAt ? message.sentAt.toISOString() : null,
      authorName: message.authorName?.trim() || null,
    }));

    return {
      requesterUserId: row.userId,
      detail: {
        ref: row.ref,
        status: row.status,
        severity: opsSupportSeverity(row.severity),
        category: row.category,
        subject: row.subject,
        email: row.email,
        name: row.name,
        planHint: row.planHint,
        locale: row.locale,
        householdId: row.householdId,
        createdAt: row.createdAt.toISOString(),
        slaDueAt: row.slaDueAt.toISOString(),
        firstReplyAt: row.firstReplyAt ? row.firstReplyAt.toISOString() : null,
        confirmationSentAt: row.confirmationSentAt
          ? row.confirmationSentAt.toISOString()
          : null,
        messages: thread,
      },
    };
  });
}

/**
 * Status and severity only. A real change writes one history event.
 * Closed and spam set `closedAt`; leaving them clears it.
 */
export async function updateOpsSupportTriage(
  ref: string,
  actorUserId: string,
  input: OpsSupportTriageInput,
): Promise<OpsSupportTicketLoaded | null> {
  if (!isOpsSupportRef(ref)) return null;
  const changed = await withServiceDbTransaction(async (db) => {
    const [row] = await db
      .select({
        id: supportTickets.id,
        status: supportTickets.status,
        severity: supportTickets.severity,
      })
      .from(supportTickets)
      .where(eq(supportTickets.ref, ref))
      .limit(1);
    if (!row) return false;
    const plan = opsSupportTriagePlan(
      {
        status: row.status,
        severity: opsSupportSeverity(row.severity),
      },
      input,
    );
    if (!plan.changed || !plan.eventBody) return true;
    const now = new Date();
    const purgeAfter =
      plan.closedAt === "set"
        ? opsSupportPurgeAfter(now, input.status === "spam" ? "spam" : "closed")
        : null;
    await db
      .update(supportTickets)
      .set({
        status: input.status,
        severity: input.severity,
        updatedAt: now,
        lastActivityAt: now,
        ...(plan.closedAt === "set"
          ? { closedAt: now, purgeAfter }
          : plan.closedAt === "clear"
            ? { closedAt: null, purgeAfter: null }
            : {}),
      })
      .where(eq(supportTickets.id, row.id));
    await db.insert(supportTicketMessages).values({
      ticketId: row.id,
      kind: "event",
      authorUserId: actorUserId,
      bodyText: plan.eventBody,
    });
    return true;
  });
  if (!changed) return null;
  return getOpsSupportTicket(ref);
}

/** Open and waiting counts for the bot digest. No ticket text. */
export async function loadOpsSupportDigestCounts(
  now: Date,
): Promise<OpsSupportDigestCounts> {
  const rows = await withServiceDb((db) =>
    db
      .select({
        status: supportTickets.status,
        severity: supportTickets.severity,
        category: supportTickets.category,
        createdAt: supportTickets.createdAt,
        slaDueAt: supportTickets.slaDueAt,
        firstReplyAt: supportTickets.firstReplyAt,
      })
      .from(supportTickets)
      .where(inArray(supportTickets.status, ["open", "waiting"])),
  );
  return summarizeOpsSupportDigest(
    rows.map((row) => ({
      status: row.status,
      severity: row.severity,
      category: row.category,
      createdAt: row.createdAt.toISOString(),
      slaDueAt: row.slaDueAt.toISOString(),
      firstReplyAt: row.firstReplyAt ? row.firstReplyAt.toISOString() : null,
    })),
    now,
  );
}
