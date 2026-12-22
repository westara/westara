import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { sendFeedbackReceiptEmail } from "@/lib/captain/feedback/feedback-receipt-email";
import { feedbackSubmitSchema } from "@/lib/captain/feedback/feedback-shared";
import { resolveFeedbackTopicForSubmit } from "@/lib/captain/feedback/feedback-topic-infer-shared";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import { withUserDb } from "@/lib/db";
import { userFeedback } from "@/lib/db/domain-schema";
import { notifyFeedbackStaffAlerts } from "@/lib/ops/feedback-staff-alerts";
import { notifyFeedbackSubmitted } from "@/lib/ops/feedback-webhook";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const parsed = feedbackSubmitSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const msg = first?.message ?? "Invalid input";
    return jsonApiError(
      { error: msg, code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "feedback_submit");
  } catch (err) {
    if (isRateLimitExceededError(err)) {
      return jsonApiError(
        { error: err.message, code: "RATE_LIMITED", requestId },
        429,
      );
    }
    return mapApiError(err, {
      route: "feedback.submit",
      userId,
      requestId,
      fallbackMessage: "Could not save feedback",
    });
  }

  const d = parsed.data;
  const topic = resolveFeedbackTopicForSubmit({
    explicitTopic: d.topic,
    pageUrl: d.page_url,
    body: d.body,
  });

  try {
    const inserted = await withUserDb(userId, async (db) => {
      const [row] = await db
        .insert(userFeedback)
        .values({
          userId,
          topic,
          body: d.body,
          sentiment: d.sentiment,
          pageUrl: d.page_url ?? null,
          screenshotData: d.screenshot_data ?? null,
          // LEGAL-REVIEW-PENDING — Legal is reviewing reply-wish storage.
          replyRequested: d.reply_requested,
        })
        .returning({
          id: userFeedback.id,
          createdAt: userFeedback.createdAt,
        });
      return row ?? null;
    });

    if (!inserted) {
      return mapApiError(new Error("FEEDBACK_INSERT_EMPTY"), {
        route: "feedback.submit",
        userId,
        requestId,
        fallbackMessage: "Could not save feedback",
      });
    }

    void notifyFeedbackSubmitted({
      feedbackId: inserted.id,
      userId,
      topic,
      sentiment: d.sentiment,
      pageUrl: d.page_url ?? null,
      body: d.body,
      hasScreenshot: Boolean(d.screenshot_data),
      occurredAt: inserted.createdAt.toISOString(),
      replyRequested: d.reply_requested,
    });
    void notifyFeedbackStaffAlerts({
      feedbackId: inserted.id,
      userId,
      topic,
      sentiment: d.sentiment,
      pageUrl: d.page_url ?? null,
      body: d.body,
      hasScreenshot: Boolean(d.screenshot_data),
      replyRequested: d.reply_requested,
    });

    const locale = await getUserLocale(userId).catch(() => null);
    const emailed = await sendFeedbackReceiptEmail({
      userId,
      locale,
      body: d.body,
      replyRequested: d.reply_requested,
    });

    return NextResponse.json({ ok: true, requestId, emailed });
  } catch (error) {
    return mapApiError(error, {
      route: "feedback.submit",
      userId,
      requestId,
      fallbackMessage: "Could not save feedback",
    });
  }
}
