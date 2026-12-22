import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { respondEtoroConnectFailure } from "@/lib/captain/etoro-connect/etoro-connect-route-error";
import {
  connectEtoro,
  validateReadKey,
} from "@/lib/captain/etoro-connect/etoro-connect-service";
import {
  markEtoroConnectSyncError,
  syncEtoroConnection,
} from "@/lib/captain/etoro-connect/etoro-connect-sync";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z
  .object({
    accountId: z.string().uuid().optional(),
    apiKey: z.string().min(8).max(512),
    userKey: z.string().min(8).max(2048),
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
    await consumeUserRateLimit(userId, "etoro_connect_connect");
    if (body.previewOnly) {
      const preview = await validateReadKey({
        apiKey: body.apiKey,
        userKey: body.userKey,
      });
      return NextResponse.json({ preview });
    }

    const accountId = body.accountId;
    if (!accountId) {
      return jsonApiError(
        { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
        400,
      );
    }

    await assertCanWriteCaptainData(userId);
    const connection = await connectEtoro(
      userId,
      {
        accountId,
        apiKey: body.apiKey,
        userKey: body.userKey,
      },
      personFilter,
    );
    let sync: Awaited<ReturnType<typeof syncEtoroConnection>> | null = null;
    try {
      sync = await syncEtoroConnection(userId, connection.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : "SYNC_FAILED";
      logger.warn("etoro_connect.initial_sync_failed", {
        code: /^[A-Z][A-Z0-9_]+$/.test(message) ? message : "SYNC_FAILED",
        requestId,
      });
      try {
        await markEtoroConnectSyncError(userId, connection.id, message);
      } catch {
        /* ignore */
      }
    }
    return NextResponse.json({ connection, sync, requestId });
  } catch (err) {
    return respondEtoroConnectFailure(err, {
      requestId,
      userId,
      route: "etoro_connect.connect",
    });
  }
}
