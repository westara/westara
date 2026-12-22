import "server-only";

import { sql } from "drizzle-orm";
import {
  POSTHOG_DELETION_ALERT_ATTEMPTS,
  posthogBulkDeleteSucceeded,
  posthogDeletionBackoffMs,
  posthogDeletionDistinctIds,
  resolvePosthogApiHost,
} from "@/lib/analytics/posthog-shared";
import { withOwnerDb } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * PostHog person + event deletion (L-67 step 5). Documented path:
 * POST /api/projects/:id/persons/bulk_delete/ with distinct_ids + delete_events
 * (https://posthog.com/docs/privacy/data-deletion). Needs person profiles,
 * so events are captured as identified events.
 *
 * Needs POSTHOG_PERSONAL_API_KEY (scope person:write) and POSTHOG_PROJECT_ID.
 */
export type PosthogDeleteOutcome = "ok" | "failed" | "skipped";

export async function requestPosthogPersonDeletion(
  distinctIds: string[],
): Promise<{ outcome: PosthogDeleteOutcome; status?: number }> {
  const apiKey = process.env.POSTHOG_PERSONAL_API_KEY?.trim();
  const projectId = process.env.POSTHOG_PROJECT_ID?.trim();
  if (!apiKey || !projectId) return { outcome: "skipped" };
  if (distinctIds.length === 0) return { outcome: "ok" };
  try {
    const res = await fetch(
      `${resolvePosthogApiHost()}/api/projects/${encodeURIComponent(projectId)}/persons/bulk_delete/`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          distinct_ids: distinctIds,
          delete_events: true,
        }),
        signal: AbortSignal.timeout(5000),
      },
    );
    const body = await res.json().catch(() => null);
    return posthogBulkDeleteSucceeded(res.status, body)
      ? { outcome: "ok", status: res.status }
      : { outcome: "failed", status: res.status };
  } catch {
    return { outcome: "failed" };
  }
}

/** Persist hashed distinct ids for the retry cron. Never throws. */
export async function enqueuePosthogDeletion(
  distinctIds: string[],
  reason: "failed" | "skipped",
  status?: number,
): Promise<boolean> {
  try {
    await withOwnerDb(async (db) => {
      await db.execute(sql`
        insert into posthog_deletion_queue (distinct_ids, reason, last_status)
        values (${sql`array[${sql.join(
          distinctIds.map((d) => sql`${d}`),
          sql`, `,
        )}]::text[]`}, ${reason}, ${status ?? null})
      `);
    });
    return true;
  } catch (err) {
    logger.error("posthog.deletion_enqueue_failed", {
      message: err instanceof Error ? err.name : "unknown",
    });
    return false;
  }
}

/**
 * Best-effort deletion on account/household delete. Never throws, never blocks.
 * A failed delete, or a skipped one while capture is configured, is queued for
 * the retry cron.
 */
export async function deletePosthogPersonsForAccount(input: {
  userId?: string | null;
  householdIds?: string[];
}): Promise<{ outcome: PosthogDeleteOutcome; queued: boolean }> {
  try {
    const distinctIds = posthogDeletionDistinctIds(input);
    if (distinctIds.length === 0) return { outcome: "ok", queued: false };
    const r = await requestPosthogPersonDeletion(distinctIds);
    if (r.outcome === "ok") return { outcome: "ok", queued: false };
    // Skipped without capture configured: nothing was ever sent, nothing to queue.
    if (r.outcome === "skipped" && !process.env.POSTHOG_API_KEY?.trim()) {
      return { outcome: "skipped", queued: false };
    }
    logger.warn("account_delete.posthog_deferred", {
      outcome: r.outcome,
      status: r.status,
    });
    const queued = await enqueuePosthogDeletion(
      distinctIds,
      r.outcome,
      r.status,
    );
    return { outcome: r.outcome, queued };
  } catch {
    return { outcome: "failed", queued: false };
  }
}

type QueueRow = {
  id: string | number;
  distinct_ids: string[];
  attempts: number;
};

function rowsOf(result: unknown): QueueRow[] {
  if (Array.isArray(result)) return result as QueueRow[];
  const rows = (result as { rows?: unknown })?.rows;
  return Array.isArray(rows) ? (rows as QueueRow[]) : [];
}

export type PosthogDeletionRetryResult = {
  due: number;
  deleted: number;
  failed: number;
  skipped: number;
  alerting: number;
};

/** Cron: retry queued deletions. Rows are removed only after PostHog accepts. */
export async function retryQueuedPosthogDeletions(
  limit = 50,
): Promise<PosthogDeletionRetryResult> {
  const result: PosthogDeletionRetryResult = {
    due: 0,
    deleted: 0,
    failed: 0,
    skipped: 0,
    alerting: 0,
  };
  // Claim the due rows in one statement: take the rows, count the attempt and
  // push the next attempt out. Without the claim two overlapping cron runs
  // read the same rows, both count the same attempt and both write the same
  // backoff, so the ladder never advances and the alert never fires.
  const rows = await withOwnerDb(async (db) =>
    rowsOf(
      await db.execute(sql`
        update posthog_deletion_queue
        set attempts = attempts + 1,
            next_attempt_at = now() + interval '1 minute',
            updated_at = now()
        where id in (
          select id from posthog_deletion_queue
          where next_attempt_at <= now()
          order by next_attempt_at asc
          limit ${limit}
          for update skip locked
        )
        returning id, distinct_ids, attempts
      `),
    ),
  );
  result.due = rows.length;
  for (const row of rows) {
    const r = await requestPosthogPersonDeletion(row.distinct_ids);
    if (r.outcome === "ok") {
      await withOwnerDb((db) =>
        db.execute(
          sql`delete from posthog_deletion_queue where id = ${row.id}`,
        ),
      );
      result.deleted += 1;
      continue;
    }
    if (r.outcome === "skipped") result.skipped += 1;
    else result.failed += 1;
    const attempts = row.attempts;
    if (attempts >= POSTHOG_DELETION_ALERT_ATTEMPTS) result.alerting += 1;
    const next = new Date(Date.now() + posthogDeletionBackoffMs(attempts));
    await withOwnerDb((db) =>
      db.execute(sql`
        update posthog_deletion_queue
        set reason = ${r.outcome},
            last_status = ${r.status ?? null}, next_attempt_at = ${next},
            updated_at = now()
        where id = ${row.id}
      `),
    );
  }
  if (result.alerting > 0) {
    logger.error("posthog.deletion_retry_exhausted", { rows: result.alerting });
  }
  return result;
}
