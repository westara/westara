/**
 * Delete Hilfe & Kontakt tickets whose retention horizon has passed.
 * Contract-relevant tickets stay: the contract-link table is not here yet.
 * Messages cascade with the ticket.
 */
import "server-only";

import { and, asc, eq, inArray, isNotNull, lte } from "drizzle-orm";

import {
  RETENTION_PURGE_BATCH,
  RETENTION_PURGE_MAX_BATCHES,
} from "@/lib/captain/feedback/feedback-retention-shared";
import { purgeExpiredHelpPublicVotes } from "@/lib/captain/help/help-public-vote";
import { withServiceDb } from "@/lib/db";
import { supportTickets } from "@/lib/db/support-tickets-schema";

export type SupportPurgeResult = {
  tickets: number;
  votes: number;
};

export async function purgeExpiredSupportData(
  now = new Date(),
): Promise<SupportPurgeResult> {
  let tickets = 0;
  for (let batch = 0; batch < RETENTION_PURGE_MAX_BATCHES; batch++) {
    const removed = await withServiceDb(async (db) => {
      const due = await db
        .select({ id: supportTickets.id })
        .from(supportTickets)
        .where(
          and(
            isNotNull(supportTickets.purgeAfter),
            lte(supportTickets.purgeAfter, now),
            eq(supportTickets.contractRelevant, false),
          ),
        )
        .orderBy(asc(supportTickets.purgeAfter))
        .limit(RETENTION_PURGE_BATCH);
      if (due.length === 0) return 0;
      const rows = await db
        .delete(supportTickets)
        .where(
          and(
            inArray(
              supportTickets.id,
              due.map((row) => row.id),
            ),
            eq(supportTickets.contractRelevant, false),
            isNotNull(supportTickets.purgeAfter),
            lte(supportTickets.purgeAfter, now),
          ),
        )
        .returning({ id: supportTickets.id });
      return rows.length;
    });
    tickets += removed;
    if (removed < RETENTION_PURGE_BATCH) break;
  }
  const votes = await purgeExpiredHelpPublicVotes(now);
  return { tickets, votes: votes.deleted };
}
