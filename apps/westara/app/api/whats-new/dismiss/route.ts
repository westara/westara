import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  dismissFromPublicChangelog,
  dismissWhatsNewRelease,
} from "@/lib/captain/whats-new/whats-new-service";
import { logger } from "@/lib/logger";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

/** Persist that this captain has closed one LIVE release. */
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

  const parsed = dismissFromPublicChangelog(json);
  if (!parsed.ok) {
    return jsonApiError(
      { error: "Invalid input", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "whats_new_dismiss");
  } catch (err) {
    if (isRateLimitExceededError(err)) {
      return jsonApiError(
        { error: err.message, code: "RATE_LIMITED", requestId },
        429,
      );
    }
    logger.error("whats-new.dismiss.rate-limit", {
      requestId,
      userId,
      releaseId: parsed.releaseId,
    });
    return jsonApiError(
      { error: "Could not close", code: "INTERNAL", requestId },
      500,
    );
  }

  try {
    await dismissWhatsNewRelease({
      userId,
      releaseId: parsed.releaseId,
    });
    return NextResponse.json({ ok: true, requestId });
  } catch {
    logger.error("whats-new.dismiss.failed", {
      requestId,
      userId,
      releaseId: parsed.releaseId,
    });
    return jsonApiError(
      { error: "Could not close", code: "INTERNAL", requestId },
      500,
    );
  }
}
