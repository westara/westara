import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { upsertHelpArticleVote } from "@/lib/captain/help/help-useful-service";
import { helpUsefulSubmitSchema } from "@/lib/captain/help/help-useful-shared";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

/**
 * Help & Learn guide thumbs (Ja / Eher nicht).
 * Not the free-text feedback inbox (`POST /api/feedback`).
 */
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

  const parsed = helpUsefulSubmitSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const msg = first?.message ?? "Invalid input";
    return jsonApiError(
      { error: msg, code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "help_useful_vote");
  } catch (err) {
    if (isRateLimitExceededError(err)) {
      return jsonApiError(
        { error: err.message, code: "RATE_LIMITED", requestId },
        429,
      );
    }
    return mapApiError(err, {
      route: "help.useful",
      userId,
      requestId,
      fallbackMessage: "Could not save vote",
    });
  }

  try {
    await upsertHelpArticleVote({
      userId,
      itemId: parsed.data.itemId,
      value: parsed.data.value,
    });
    return NextResponse.json({ ok: true, requestId });
  } catch (error) {
    return mapApiError(error, {
      route: "help.useful",
      userId,
      requestId,
      fallbackMessage: "Could not save vote",
    });
  }
}
