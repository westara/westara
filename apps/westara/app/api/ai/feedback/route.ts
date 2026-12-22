import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { recordAiAnswerFeedback } from "@/lib/captain/ai/ai-answer-feedback";
import { sanitizeAiFeedbackPayload } from "@/lib/captain/ai/ai-answer-feedback-shared";
import { aiAnswerFeedbackBodySchema } from "@/lib/validations";

/** POST /api/ai/feedback — thumbs on Explain / Ask. No PII. Transport only. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonApiError(
      {
        error: "Invalid request body",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  const parsed = aiAnswerFeedbackBodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonApiError(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid request",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  const payload = sanitizeAiFeedbackPayload(parsed.data);
  if (!payload) {
    return jsonApiError(
      {
        error: "Invalid feedback",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    await recordAiAnswerFeedback(userId, payload);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "ai.feedback.post",
      userId,
      requestId,
      fallbackMessage: "Could not save feedback.",
    });
  }
}
