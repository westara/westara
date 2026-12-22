import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { shouldSentryMappedFailure } from "@/lib/api/mapped-route-error-shared";
import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { syncBtcWatchForAccount } from "@/lib/captain/btc-watch/btc-watch-sync";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import { reportWarning } from "@/lib/observability/report-exception";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({
  accountId: z.string().uuid(),
});

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    await consumeUserRateLimit(userId, "btc_watch_manual_sync");
    const result = await syncBtcWatchForAccount(userId, body.accountId);
    return NextResponse.json({ result });
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    if (isRateLimitExceededError(err)) {
      return jsonApiError(
        { error: err.message, code: "RATE_LIMITED", requestId },
        429,
      );
    }
    const message = err instanceof Error ? err.message : "SYNC_FAILED";
    logger.warn("btc_watch.manual_sync_failed", { message, requestId });

    const known: Record<string, { status: number; error: string }> = {
      CONNECTION_NOT_FOUND: {
        status: 404,
        error: "No watch-only connection on this account.",
      },
      STALE_CONNECTION: {
        status: 409,
        error: "Watch-only key changed during sync. Run Sync now again.",
      },
      SYNC_IN_PROGRESS: {
        status: 409,
        error: "A sync is already running for this wallet. Try again shortly.",
      },
      ENCRYPTION_REQUIRED: {
        status: 503,
        error:
          "Watch-only key is not encrypted at rest. Set INTEGRATION_SECRETS_KEY and reconnect.",
      },
      PLAINTEXT_SECRET_REFUSED: {
        status: 503,
        error:
          "Watch-only key is not encrypted at rest. Set INTEGRATION_SECRETS_KEY and reconnect.",
      },
      INDEXER_URL_MISSING: {
        status: 400,
        error:
          "Custom indexer is misconfigured. Disconnect and reconnect watch-only.",
      },
      INDEXER_URL_INVALID: {
        status: 400,
        error:
          "Custom indexer is misconfigured. Disconnect and reconnect watch-only.",
      },
      BTC_WATCH_DISABLED: {
        status: 503,
        error: "Bitcoin watch-only sync is disabled.",
      },
      INDEXER_UNRELIABLE: {
        status: 502,
        error:
          "Bitcoin indexer is unreliable right now. Try again shortly, or check a custom Esplora URL.",
      },
    };

    const mapped = known[message];
    // History can still throw this after retries. A warning keeps the issue
    // off the error stream. The balance walk checkpoints instead of throwing.
    if (message === "INDEXER_UNRELIABLE" && mapped) {
      reportWarning("btc_watch.indexer_unreliable", {
        requestId,
        route: "btc_watch.sync",
        userId,
        tags: { code: "INDEXER_UNRELIABLE" },
      });
      return NextResponse.json(
        { error: mapped.error, code: message, requestId },
        {
          status: mapped.status,
          headers: { [REQUEST_ID_HEADER]: requestId },
        },
      );
    }
    if (mapped && !shouldSentryMappedFailure(mapped.status)) {
      return NextResponse.json(
        { error: mapped.error, code: message, requestId },
        {
          status: mapped.status,
          headers: { [REQUEST_ID_HEADER]: requestId },
        },
      );
    }
    if (mapped) {
      return mapApiError(err, {
        route: "btc_watch.sync",
        userId,
        requestId,
        fallbackMessage: mapped.error,
        fallbackStatus: mapped.status,
      });
    }
    return mapApiError(err, {
      route: "btc_watch.sync",
      userId,
      requestId,
      fallbackMessage: "Bitcoin sync failed. Try again shortly.",
      fallbackStatus: 502,
    });
  }
}
