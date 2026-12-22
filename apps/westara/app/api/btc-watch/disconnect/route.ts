import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { disconnectBtcWatch } from "@/lib/captain/btc-watch/btc-watch-service";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  accountId: z.string().uuid(),
  /** Remove Logbook rows imported from chain (btc: external_ref). Default false. */
  wipeImportedHistory: z.boolean().optional(),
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
    const result = await disconnectBtcWatch(userId, body.accountId, {
      wipeImportedHistory: body.wipeImportedHistory === true,
    });
    return NextResponse.json({ ok: true, wipedImports: result.wipedImports });
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    return mapApiError(err, {
      route: "btc_watch.disconnect",
      userId,
      requestId,
      fallbackMessage: "Could not disconnect watch-only.",
    });
  }
}
