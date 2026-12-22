import "server-only";

import { asc, lt, sql } from "drizzle-orm";

import {
  AI_CONVERSATION_RETENTION_DAYS,
  AI_CONVERSATION_RETENTION_SAMPLE_LIMIT,
  aiConversationRetentionCutoff,
  type ExpiredAiConversationList,
} from "@/lib/captain/ai/ai-conversation-retention-shared";
import { withOwnerDb } from "@/lib/db";
import { aiConversations } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

function expiredWhere(cutoff: Date) {
  return lt(aiConversations.updatedAt, cutoff);
}

/**
 * Cross-tenant census of threads whose last activity is older than 30 days.
 * Selects id only — never title, messages, or user_id.
 */
export async function listExpiredAiConversations(options?: {
  now?: Date;
  sampleLimit?: number;
}): Promise<ExpiredAiConversationList> {
  const now = options?.now ?? new Date();
  const cutoff = aiConversationRetentionCutoff(now);
  const cutoffIso = cutoff.toISOString();
  const sampleLimit =
    options?.sampleLimit ?? AI_CONVERSATION_RETENTION_SAMPLE_LIMIT;

  return withOwnerDb(async (db) => {
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(aiConversations)
      .where(expiredWhere(cutoff));

    const samples = await db
      .select({ id: aiConversations.id })
      .from(aiConversations)
      .where(expiredWhere(cutoff))
      .orderBy(asc(aiConversations.updatedAt))
      .limit(sampleLimit);

    const count = countRow?.count ?? 0;
    const sampleIds = samples.map((row) => row.id);

    logger.info("ai.conversations.retention.list", {
      count,
      sampleIds,
      cutoffIso,
      retentionDays: AI_CONVERSATION_RETENTION_DAYS,
    });

    return { count, cutoffIso, sampleIds };
  });
}

/**
 * Delete expired `ai_conversations` rows (messages live as jsonb on the row).
 * Does not touch ledger, household, accounts, or `audit_log` (thumbs / usage).
 * Caller must gate this behind `--execute`. Idempotent.
 */
export async function deleteExpiredAiConversations(options?: {
  now?: Date;
}): Promise<{ deleted: number; cutoffIso: string; sampleIds: string[] }> {
  const now = options?.now ?? new Date();
  const cutoff = aiConversationRetentionCutoff(now);
  const cutoffIso = cutoff.toISOString();

  return withOwnerDb(async (db) => {
    const removed = await db
      .delete(aiConversations)
      .where(expiredWhere(cutoff))
      .returning({ id: aiConversations.id });

    const deleted = removed.length;
    const sampleIds = removed
      .slice(0, AI_CONVERSATION_RETENTION_SAMPLE_LIMIT)
      .map((row) => row.id);

    logger.info("ai.conversations.retention.deleted", {
      deleted,
      sampleIds,
      cutoffIso,
      retentionDays: AI_CONVERSATION_RETENTION_DAYS,
    });

    return { deleted, cutoffIso, sampleIds };
  });
}
