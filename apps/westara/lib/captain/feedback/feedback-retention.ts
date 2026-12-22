import "server-only";

import { inArray, sql } from "drizzle-orm";

import {
  FEEDBACK_DUE_SQL,
  RETENTION_PURGE_BATCH,
  RETENTION_PURGE_MAX_BATCHES,
} from "@/lib/captain/feedback/feedback-retention-shared";
import { withServiceDb } from "@/lib/db";
import { userFeedback } from "@/lib/db/domain-schema";

export type FeedbackPurgeResult = {
  deleted: number;
};

function dueClause(now: Date) {
  const [before, after] = FEEDBACK_DUE_SQL.split("$NOW");
  if (after == null) {
    throw new Error("feedback purge predicate is missing $NOW");
  }
  return sql`${sql.raw(before)} ${now} ${sql.raw(after)}`;
}

/** Delete feedback created at least 12 calendar months ago. Counts only. */
export async function purgeExpiredFeedback(
  now = new Date(),
): Promise<FeedbackPurgeResult> {
  const whereDue = dueClause(now);
  let deleted = 0;
  for (let batch = 0; batch < RETENTION_PURGE_MAX_BATCHES; batch++) {
    const removed = await withServiceDb(async (db) => {
      const due = await db
        .select({ id: userFeedback.id })
        .from(userFeedback)
        .where(whereDue)
        .orderBy(userFeedback.createdAt)
        .limit(RETENTION_PURGE_BATCH);
      if (due.length === 0) return 0;
      const rows = await db
        .delete(userFeedback)
        .where(
          inArray(
            userFeedback.id,
            due.map((row) => row.id),
          ),
        )
        .returning({ id: userFeedback.id });
      return rows.length;
    });
    deleted += removed;
    if (removed < RETENTION_PURGE_BATCH) break;
  }
  return { deleted };
}
