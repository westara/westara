import { NextResponse } from "next/server";
import { z } from "zod";
import { domainErrorCode } from "@/lib/api/domain-error-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { shouldSentryMappedFailure } from "@/lib/api/mapped-route-error-shared";
import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBtcWatchConnectError } from "@/lib/captain/btc-watch/btc-watch-connect-error-shared";
import {
  connectBtcWatch,
  previewBtcWatchConnect,
} from "@/lib/captain/btc-watch/btc-watch-service";
import { syncBtcWatchConnection } from "@/lib/captain/btc-watch/btc-watch-sync";
import { EntitlementError } from "@/lib/entitlements/access";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
  accountId: z.string().uuid(),
  /** Allow padded pastes; service trims + parses. */
  extendedPublicKey: z.string().min(8).max(512),
  scriptType: z.enum(["p2wpkh", "p2sh-p2wpkh", "p2pkh"]).optional(),
  customEsploraUrl: z.string().max(512).nullable().optional(),
  previewOnly: z.boolean().optional(),
  /** Clear all BTC Logbook rows on this account before connecting. */
  replaceBtcLedger: z.boolean().optional(),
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
    await consumeUserRateLimit(userId, "btc_watch_connect");
    if (body.customEsploraUrl?.trim()) {
      await consumeUserRateLimit(userId, "btc_watch_custom_connect");
    }

    if (body.previewOnly) {
      const preview = await previewBtcWatchConnect(userId, body);
      return NextResponse.json({ preview });
    }

    await assertCanWriteCaptainData(userId);
    const connection = await connectBtcWatch(userId, {
      accountId: body.accountId,
      extendedPublicKey: body.extendedPublicKey.trim(),
      scriptType: body.scriptType,
      customEsploraUrl: body.customEsploraUrl,
      replaceBtcLedger: body.replaceBtcLedger === true,
    });
    // Persist succeeds first — sync is best-effort (may partial / time out)
    let sync: Awaited<ReturnType<typeof syncBtcWatchConnection>> | null = null;
    try {
      sync = await syncBtcWatchConnection(userId, connection.id);
    } catch (err) {
      if (err instanceof EntitlementError) throw err;
      logger.warn("btc_watch.initial_sync_failed", {
        connectionId: connection.id.slice(0, 8),
        err: err instanceof Error ? err.message : "error",
      });
    }

    return NextResponse.json({ connection, sync });
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    if (isRateLimitExceededError(err)) {
      return jsonApiError(
        { error: err.message, code: "RATE_LIMITED", requestId },
        429,
      );
    }
    const code =
      domainErrorCode(err) ?? (err instanceof Error ? err.message : "UNKNOWN");
    const mapped = mapBtcWatchConnectError(code);
    logger.warn("btc_watch.connect_failed", {
      code: code.slice(0, 200),
      status: mapped.status,
      requestId,
    });
    // 4xx/503 domain codes return as mapped. Unknown 5xx go through mapApiError
    // for Sentry + structured logs (public body still uses mapped.error).
    if (shouldSentryMappedFailure(mapped.status)) {
      return mapApiError(err, {
        route: "btc_watch.connect",
        userId,
        requestId,
        fallbackMessage: mapped.error,
        fallbackStatus: mapped.status,
      });
    }
    return NextResponse.json(
      { error: mapped.error, code, requestId },
      {
        status: mapped.status,
        headers: { [REQUEST_ID_HEADER]: requestId },
      },
    );
  }
}
