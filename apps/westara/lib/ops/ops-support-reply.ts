/**
 * One mail to the requester, or an internal note that never leaves Ops.
 * From is Westara Support. A send stays locked until Resend accepts it.
 */
import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import {
  WESTARA_SUPPORT_FROM,
  WESTARA_TRANSACTIONAL_REPLY_TO,
} from "@/lib/auth/email-provider-shared";
import { getAppBaseUrl } from "@/lib/billing/config";
import { withServiceDbTransaction } from "@/lib/db";
import {
  supportTicketMessages,
  supportTickets,
} from "@/lib/db/support-tickets-schema";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import {
  getOpsSupportTicket,
  type OpsSupportTicketLoaded,
} from "@/lib/ops/ops-support";
import {
  buildOpsSupportReplyEmail,
  opsSupportReplyAddress,
  opsSupportReplyGate,
} from "@/lib/ops/ops-support-reply-shared";
import { opsSupportReplyStatusPatch } from "@/lib/ops/ops-support-waiting-shared";

export type OpsSupportWriteResult =
  | { ok: true; detail: OpsSupportTicketLoaded["detail"] }
  | { ok: false; status: number; error: string };

function firstInbound(detail: OpsSupportTicketLoaded["detail"]): string {
  return (
    detail.messages.find((message) => message.kind === "inbound")?.body ?? ""
  );
}

export async function addOpsSupportNote(input: {
  ref: string;
  actorUserId: string;
  body: string;
}): Promise<OpsSupportWriteResult> {
  const saved = await withServiceDbTransaction(async (db) => {
    const [row] = await db
      .select({ id: supportTickets.id })
      .from(supportTickets)
      .where(eq(supportTickets.ref, input.ref))
      .limit(1);
    if (!row) return false;
    const now = new Date();
    await db.insert(supportTicketMessages).values({
      ticketId: row.id,
      kind: "note",
      authorUserId: input.actorUserId,
      bodyText: input.body,
    });
    await db
      .update(supportTickets)
      .set({ updatedAt: now, lastActivityAt: now })
      .where(eq(supportTickets.id, row.id));
    return true;
  });
  if (!saved) return { ok: false, status: 404, error: "Ticket not found" };
  const loaded = await getOpsSupportTicket(input.ref);
  if (!loaded) return { ok: false, status: 404, error: "Ticket not found" };
  return { ok: true, detail: loaded.detail };
}

export async function sendOpsSupportReply(input: {
  ref: string;
  actorUserId: string;
  body: string;
}): Promise<OpsSupportWriteResult> {
  const loaded = await getOpsSupportTicket(input.ref);
  if (!loaded) return { ok: false, status: 404, error: "Ticket not found" };
  if (loaded.detail.status === "spam") {
    return { ok: false, status: 400, error: "Spam tickets are not mailed." };
  }
  const to = opsSupportReplyAddress(loaded.detail.email);
  if (!to) {
    return {
      ok: false,
      status: 400,
      error: "This ticket has no address to mail.",
    };
  }
  if (!isResendConfigured()) {
    return {
      ok: false,
      status: 503,
      error: "Email provider is not configured",
    };
  }

  const now = new Date();
  const reserved = await withServiceDbTransaction(async (db) => {
    const [ticket] = await db
      .select({
        id: supportTickets.id,
        status: supportTickets.status,
      })
      .from(supportTickets)
      .where(eq(supportTickets.ref, input.ref))
      .limit(1);
    if (!ticket) return { kind: "missing" as const };
    if (ticket.status === "spam") return { kind: "spam" as const };
    await db
      .update(supportTickets)
      .set({ updatedAt: now })
      .where(eq(supportTickets.id, ticket.id));
    const unsent = await db
      .select({
        id: supportTicketMessages.id,
        createdAt: supportTicketMessages.createdAt,
      })
      .from(supportTicketMessages)
      .where(
        and(
          eq(supportTicketMessages.ticketId, ticket.id),
          eq(supportTicketMessages.kind, "outbound"),
          isNull(supportTicketMessages.sentAt),
        ),
      )
      .orderBy(asc(supportTicketMessages.createdAt));
    const staleIds: string[] = [];
    for (const row of unsent) {
      const gate = opsSupportReplyGate(row.createdAt.toISOString(), now);
      if (gate === "locked") return { kind: "locked" as const };
      if (gate === "stale") staleIds.push(row.id);
    }
    if (staleIds.length > 0) {
      await db
        .delete(supportTicketMessages)
        .where(inArray(supportTicketMessages.id, staleIds));
    }
    const [created] = await db
      .insert(supportTicketMessages)
      .values({
        ticketId: ticket.id,
        kind: "outbound",
        authorUserId: input.actorUserId,
        bodyText: input.body,
      })
      .returning({ id: supportTicketMessages.id });
    return {
      kind: "reserved" as const,
      messageId: created?.id,
      ticketId: ticket.id,
    };
  });

  if (reserved.kind === "missing") {
    return { ok: false, status: 404, error: "Ticket not found" };
  }
  if (reserved.kind === "spam") {
    return { ok: false, status: 400, error: "Spam tickets are not mailed." };
  }
  if (reserved.kind !== "reserved" || !reserved.messageId) {
    return {
      ok: false,
      status: 409,
      error: "A reply is already sending.",
    };
  }
  const messageId = reserved.messageId;
  const ticketId = reserved.ticketId;

  const footer = await resolveEmailLegalFooter({
    locale: loaded.detail.locale,
  });
  const mail = buildOpsSupportReplyEmail({
    assetOrigin: getAppBaseUrl(),
    locale: loaded.detail.locale,
    ref: loaded.detail.ref,
    subject: loaded.detail.subject,
    reply: input.body,
    original: firstInbound(loaded.detail),
    legalFooterHtml: footer.html,
  });
  const result = await sendCaptainEmail({
    to,
    from: WESTARA_SUPPORT_FROM,
    replyTo: WESTARA_TRANSACTIONAL_REPLY_TO,
    bcc: WESTARA_TRANSACTIONAL_REPLY_TO,
    subject: mail.subject,
    html: mail.html,
    text: `${mail.text}\n\n${footer.text}`,
    actor: { userId: input.actorUserId, email: to },
  });

  if (!result.ok) {
    await withServiceDbTransaction(async (db) => {
      await db
        .delete(supportTicketMessages)
        .where(eq(supportTicketMessages.id, messageId));
    });
    logger.warn("ops.support_reply.send_failed", {
      ref: input.ref,
      configured: result.configured,
    });
    return { ok: false, status: 502, error: "Could not send the reply." };
  }

  const sentAt = new Date();
  await withServiceDbTransaction(async (db) => {
    const [ticket] = await db
      .select({
        status: supportTickets.status,
        firstReplyAt: supportTickets.firstReplyAt,
      })
      .from(supportTickets)
      .where(eq(supportTickets.id, ticketId))
      .limit(1);
    await db
      .update(supportTicketMessages)
      .set({ sentAt })
      .where(eq(supportTicketMessages.id, messageId));
    if (!ticket || ticket.status === "spam") return;
    const patch = opsSupportReplyStatusPatch({
      status: ticket.status,
      firstReplyAt: ticket.firstReplyAt,
      sentAt,
    });
    await db
      .update(supportTickets)
      .set({
        status: patch.status,
        firstReplyAt: patch.firstReplyAt,
        lastActivityAt: patch.lastActivityAt,
        updatedAt: patch.updatedAt,
        closedAt: patch.closedAt,
        purgeAfter: patch.purgeAfter,
      })
      .where(eq(supportTickets.id, ticketId));
    if (patch.eventBody) {
      await db.insert(supportTicketMessages).values({
        ticketId,
        kind: "event",
        authorUserId: input.actorUserId,
        bodyText: patch.eventBody,
      });
    }
  });

  const after = await getOpsSupportTicket(input.ref);
  if (!after) return { ok: false, status: 404, error: "Ticket not found" };
  return { ok: true, detail: after.detail };
}
