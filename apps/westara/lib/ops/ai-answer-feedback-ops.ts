import "server-only";

import { and, desc, eq, gte } from "drizzle-orm";

import { AI_ANSWER_FEEDBACK_ACTION } from "@/lib/captain/ai/ai-answer-feedback-shared";
import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/schema";
import {
  type AiFeedbackOpsReport,
  aggregateAiFeedbackOpsReport,
} from "@/lib/ops/ai-answer-feedback-ops-shared";

const QUERY_WINDOW_DAYS = 30;
const QUERY_ROW_LIMIT = 5000;

export async function buildAiFeedbackOpsReport(): Promise<AiFeedbackOpsReport> {
  const generatedAt = new Date();
  const since = new Date(generatedAt);
  since.setUTCDate(since.getUTCDate() - QUERY_WINDOW_DAYS);
  since.setUTCHours(0, 0, 0, 0);

  const rows = await withOwnerDb(async (db) =>
    db
      .select({
        id: auditLog.id,
        createdAt: auditLog.createdAt,
        metadata: auditLog.metadata,
      })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, AI_ANSWER_FEEDBACK_ACTION),
          gte(auditLog.createdAt, since),
        ),
      )
      .orderBy(desc(auditLog.createdAt))
      .limit(QUERY_ROW_LIMIT),
  );

  return aggregateAiFeedbackOpsReport({
    rows,
    generatedAt,
    now: generatedAt,
  });
}
