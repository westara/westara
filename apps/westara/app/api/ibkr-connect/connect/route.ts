import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { respondIbkrConnectFailure } from "@/lib/captain/ibkr-connect/ibkr-connect-route-error";
import {
  connectIbkr,
  validateFlexToken,
} from "@/lib/captain/ibkr-connect/ibkr-connect-service";
import {
  markIbkrConnectSyncError,
  syncIbkrConnection,
} from "@/lib/captain/ibkr-connect/ibkr-connect-sync";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z
  .object({
    accountId: z.string().uuid().optional(),
    token: z.string().min(8).max(2048),
    queryId: z.string().min(1).max(64),
    previewOnly: z.boolean().optional(),
  })
  .refine((value) => value.previewOnly === true || value.accountId != null, {
    message: "accountId is required",
    path: ["accountId"],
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

  const personFilter = personFilterFromRequestUrl(request.url);

  try {
    await consumeUserRateLimit(userId, "ibkr_connect_connect");
    if (body.previewOnly) {
      const preview = await validateFlexToken({
        token: body.token,
        queryId: body.queryId,
      });
      return NextResponse.json({
        preview: {
          accountLast4: preview.accountLast4,
          ibkrAccountIdMasked: preview.ibkrAccountIdMasked,
          queryId: preview.queryId,
        },
      });
    }

    const accountId = body.accountId;
    if (!accountId) {
      return jsonApiError(
        { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
        400,
      );
    }

    await assertCanWriteCaptainData(userId);
    const connection = await connectIbkr(
      userId,
      {
        accountId,
        token: body.token,
        queryId: body.queryId,
      },
      personFilter,
    );
    let sync: Awaited<ReturnType<typeof syncIbkrConnection>> | null = null;
    try {
      sync = await syncIbkrConnection(userId, connection.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : "SYNC_FAILED";
      logger.warn("ibkr_connect.initial_sync_failed", {
        code: /^[A-Z][A-Z0-9_]+$/.test(message) ? message : "SYNC_FAILED",
        requestId,
      });
      try {
        await markIbkrConnectSyncError(userId, connection.id, message);
      } catch {
        /* ignore */
      }
    }
    return NextResponse.json({ connection, sync, requestId });
  } catch (err) {
    return respondIbkrConnectFailure(err, {
      requestId,
      userId,
      route: "ibkr_connect.connect",
    });
  }
}
