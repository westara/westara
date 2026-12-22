import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { respondWealthapiConnectFailure } from "@/lib/captain/wealthapi-connect/wealthapi-connect-route-error";
import {
  assignWealthapiRemotes,
  listWealthapiAssignRemotes,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-service";
import { syncWealthapiConnection } from "@/lib/captain/wealthapi-connect/wealthapi-connect-sync";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const postSchema = z.object({
  connectionId: z.string().uuid(),
  depotVendorAccountId: z.string().min(1).max(80),
});

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const connectionId = new URL(request.url).searchParams.get("connectionId");
  if (!connectionId) {
    return jsonApiError(
      { error: "Invalid query", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }
  try {
    const data = await listWealthapiAssignRemotes(
      userId,
      connectionId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ...data, requestId });
  } catch (err) {
    return respondWealthapiConnectFailure(err, {
      requestId,
      userId,
      route: "wealthapi_connect.assign_get",
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  let body: z.infer<typeof postSchema>;
  try {
    body = postSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }
  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = personFilterFromRequestUrl(request.url);
    const connection = await assignWealthapiRemotes(userId, body, personFilter);
    let sync = null;
    try {
      sync = await syncWealthapiConnection(userId, connection.id);
    } catch (err) {
      logger.warn("wealthapi_connect.initial_sync_failed", {
        requestId,
        message: err instanceof Error ? err.message : "error",
      });
    }
    return NextResponse.json({ connection, sync, requestId });
  } catch (err) {
    return respondWealthapiConnectFailure(err, {
      requestId,
      userId,
      route: "wealthapi_connect.assign",
    });
  }
}
