import "server-only";

import { eq } from "drizzle-orm";

import { postWebhookJson } from "@/lib/cron/webhook-post";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { logger } from "@/lib/logger";
import { buildFeedbackWebhookPayload } from "@/lib/ops/feedback-webhook-shared";

export type NotifyFeedbackSubmittedInput = {
  feedbackId: string;
  userId: string;
  topic: string;
  sentiment: string;
  pageUrl: string | null;
  body: string;
  hasScreenshot: boolean;
  occurredAt: string;
  replyRequested?: boolean;
};

/** Optional HTTPS webhook when a captain submits in-app feedback. */
export async function notifyFeedbackSubmitted(
  input: NotifyFeedbackSubmittedInput,
): Promise<void> {
  const webhookUrl = process.env.FEEDBACK_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  const userEmail = await withServiceDb(async (db) => {
    const [row] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);
    return row?.email ?? null;
  });

  const payload = buildFeedbackWebhookPayload({
    ...input,
    userEmail,
  });

  try {
    const ok = await postWebhookJson(webhookUrl, payload);
    if (!ok) {
      logger.warn("feedback.webhook_failed", {
        feedbackId: input.feedbackId,
      });
    }
  } catch (err) {
    logger.warn("feedback.webhook_error", {
      feedbackId: input.feedbackId,
      error: err instanceof Error ? err.message : "unknown",
    });
  }
}
