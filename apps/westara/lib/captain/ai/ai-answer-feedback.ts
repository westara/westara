import "server-only";

import {
  AI_ANSWER_FEEDBACK_ACTION,
  type AiFeedbackRecord,
} from "@/lib/captain/ai/ai-answer-feedback-shared";
import { withUserDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";

export async function recordAiAnswerFeedback(
  userId: string,
  payload: AiFeedbackRecord,
): Promise<void> {
  const metadata: Record<string, unknown> = {
    task: payload.task,
    rating: payload.rating,
    fingerprintHash: payload.fingerprintHash,
    toolNames: payload.toolNames,
  };
  if (payload.reasonCategory) {
    metadata.reasonCategory = payload.reasonCategory;
  }

  await withUserDb(userId, async (db) => {
    await db.insert(auditLog).values({
      userId,
      action: AI_ANSWER_FEEDBACK_ACTION,
      entityType: "ai_feedback",
      metadata,
    });
  });
}
