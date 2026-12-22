import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { EMAIL_NOTES_AUDIT_ACTIONS } from "@/lib/captain/comms/email-notes-audit";
import { NOTES_CONSENT_DUE_SQL } from "@/lib/captain/comms/notes-consent-retention-shared";
import {
  RETENTION_PURGE_BATCH,
  RETENTION_PURGE_MAX_BATCHES,
} from "@/lib/captain/feedback/feedback-retention-shared";
import type { CaptainDb } from "@/lib/db";
import { withServiceDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";

export type NotesConsentPurgeResult = {
  deleted: number;
  auditDeleted: number;
};

const NOTES_AUDIT_ACTIONS = Object.values(EMAIL_NOTES_AUDIT_ACTIONS);

function dueClause(now: Date) {
  const [before, after] = NOTES_CONSENT_DUE_SQL.split("$NOW");
  if (after == null) {
    throw new Error("notes consent purge predicate is missing $NOW");
  }
  return sql`${sql.raw(before)} ${now} ${sql.raw(after)}`;
}

function rowsOf(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows: unknown }).rows)
  ) {
    return (result as { rows: Array<Record<string, unknown>> }).rows;
  }
  return [];
}

/**
 * Null the user link on notes-consent audit rows, then delete every other
 * audit row for this account. The consent row itself stays; the profile
 * delete trigger records retention_user_id and ended_at.
 */
export async function releaseNotesConsentProofForAccountDelete(
  db: CaptainDb,
  userId: string,
): Promise<void> {
  await db
    .update(auditLog)
    .set({ userId: null })
    .where(
      and(
        eq(auditLog.userId, userId),
        inArray(auditLog.action, NOTES_AUDIT_ACTIONS),
      ),
    );
  await db.delete(auditLog).where(eq(auditLog.userId, userId));
}

/** Delete ended notes proof, and its audit rows, once the Berlin year-end has passed. */
export async function purgeExpiredNotesConsent(
  now = new Date(),
): Promise<NotesConsentPurgeResult> {
  const actions = sql.join(
    NOTES_AUDIT_ACTIONS.map((action) => sql`${action}`),
    sql`, `,
  );
  let deleted = 0;
  let auditDeleted = 0;
  for (let batch = 0; batch < RETENTION_PURGE_MAX_BATCHES; batch++) {
    const step = await withServiceDb(async (db) => {
      const result = await db.execute(sql`
        WITH due AS (
          SELECT id, COALESCE(user_id, retention_user_id) AS subject_id
          FROM email_consent
          WHERE ${dueClause(now)}
          ORDER BY COALESCE(ended_at, withdrawn_at)
          LIMIT ${RETENTION_PURGE_BATCH}
        ),
        removed_audit AS (
          DELETE FROM audit_log AS a
          WHERE a.action IN (${actions})
            AND (
              a.user_id IN (SELECT subject_id FROM due WHERE subject_id IS NOT NULL)
              OR a.entity_id IN (SELECT subject_id FROM due WHERE subject_id IS NOT NULL)
            )
            AND NOT EXISTS (
              SELECT 1
              FROM email_consent AS other
              WHERE other.id NOT IN (SELECT id FROM due)
                AND (
                  other.user_id = a.user_id
                  OR other.retention_user_id = a.user_id
                  OR other.user_id = a.entity_id
                  OR other.retention_user_id = a.entity_id
                )
            )
          RETURNING a.id
        ),
        removed_consent AS (
          DELETE FROM email_consent
          WHERE id IN (SELECT id FROM due)
          RETURNING id
        )
        SELECT
          (SELECT count(*)::int FROM due) AS due_count,
          (SELECT count(*)::int FROM removed_audit) AS audit_deleted,
          (SELECT count(*)::int FROM removed_consent) AS consent_deleted
      `);
      const row = rowsOf(result)[0] ?? {};
      const countOf = (value: unknown) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
      };
      return {
        due: countOf(row.due_count),
        auditDeleted: countOf(row.audit_deleted),
        deleted: countOf(row.consent_deleted),
      };
    });
    deleted += step.deleted;
    auditDeleted += step.auditDeleted;
    if (step.due < RETENTION_PURGE_BATCH) break;
  }
  return { deleted, auditDeleted };
}
