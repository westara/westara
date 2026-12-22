/**
 * Close Hilfe & Kontakt tickets that have been waiting 7 Berlin days
 * with no newer inbound. Idempotent: a second run finds them closed.
 */
import "server-only";

import { and, eq, inArray, max } from "drizzle-orm";

import { withServiceDbTransaction } from "@/lib/db";
import {
  supportTicketMessages,
  supportTickets,
} from "@/lib/db/support-tickets-schema";
import {
  OPS_SUPPORT_AUTO_CLOSE_EVENT,
  opsSupportAutoCloseDue,
  opsSupportPurgeAfter,
} from "@/lib/ops/ops-support-waiting-shared";

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function closeWaitingSupportTickets(
  now: Date = new Date(),
): Promise<{ closed: number }> {
  return withServiceDbTransaction(async (db) => {
    const waiting = await db
      .select({
        id: supportTickets.id,
        lastActivityAt: supportTickets.lastActivityAt,
      })
      .from(supportTickets)
      .where(eq(supportTickets.status, "waiting"));
    if (waiting.length === 0) return { closed: 0 };

    const inboundRows = await db
      .select({
        ticketId: supportTicketMessages.ticketId,
        latestInboundAt: max(supportTicketMessages.createdAt),
      })
      .from(supportTicketMessages)
      .where(
        and(
          inArray(
            supportTicketMessages.ticketId,
            waiting.map((row) => row.id),
          ),
          eq(supportTicketMessages.kind, "inbound"),
        ),
      )
      .groupBy(supportTicketMessages.ticketId);
    const inboundAt = new Map(
      inboundRows.map((row) => [row.ticketId, asDate(row.latestInboundAt)]),
    );

    let closed = 0;
    for (const ticket of waiting) {
      if (
        !opsSupportAutoCloseDue({
          status: "waiting",
          lastActivityAt: ticket.lastActivityAt,
          now,
          latestInboundAt: inboundAt.get(ticket.id) ?? null,
        })
      ) {
        continue;
      }
      const updated = await db
        .update(supportTickets)
        .set({
          status: "closed",
          closedAt: now,
          purgeAfter: opsSupportPurgeAfter(now, "closed"),
          updatedAt: now,
          lastActivityAt: now,
        })
        .where(
          and(
            eq(supportTickets.id, ticket.id),
            eq(supportTickets.status, "waiting"),
          ),
        )
        .returning({ id: supportTickets.id });
      if (updated.length === 0) continue;
      await db.insert(supportTicketMessages).values({
        ticketId: ticket.id,
        kind: "event",
        bodyText: OPS_SUPPORT_AUTO_CLOSE_EVENT,
      });
      closed += 1;
    }
    return { closed };
  });
}
