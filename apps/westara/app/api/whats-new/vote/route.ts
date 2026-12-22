import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  upsertWhatsNewVote,
  voteFromPublicChangelog,
} from "@/lib/captain/whats-new/whats-new-service";
import { logger } from "@/lib/logger";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

/**
 * What's new thumbs. A second vote updates the same row.
 * Logs never include the comment.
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

  const parsed = voteFromPublicChangelog(json);
  if (!parsed.ok) {
    return jsonApiError(
      { error: "Invalid input", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "whats_new_vote");
  } catch (err) {
    if (isRateLimitExceededError(err)) {
      return jsonApiError(
        { error: err.message, code: "RATE_LIMITED", requestId },
        429,
      );
    }
    logger.error("whats-new.vote.rate-limit", {
      requestId,
      userId,
      releaseId: parsed.vote.releaseId,
      updateId: parsed.vote.updateId,
    });
    return jsonApiError(
      { error: "Could not save vote", code: "INTERNAL", requestId },
      500,
    );
  }

  try {
    await upsertWhatsNewVote({
      userId,
      releaseId: parsed.vote.releaseId,
      updateId: parsed.vote.updateId,
      value: parsed.vote.value,
      comment: parsed.vote.comment,
    });
    return NextResponse.json({ ok: true, requestId });
  } catch {
    logger.error("whats-new.vote.failed", {
      requestId,
      userId,
      releaseId: parsed.vote.releaseId,
      updateId: parsed.vote.updateId,
    });
    return jsonApiError(
      { error: "Could not save vote", code: "INTERNAL", requestId },
      500,
    );
  }
}
