import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { respondIbkrConnectFailure } from "@/lib/captain/ibkr-connect/ibkr-connect-route-error";
import { getIbkrConnectForAccount } from "@/lib/captain/ibkr-connect/ibkr-connect-service";
import { syncIbkrConnection } from "@/lib/captain/ibkr-connect/ibkr-connect-sync";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({
  accountId: z.string().uuid().optional(),
  connectionId: z.string().uuid().optional(),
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
    await consumeUserRateLimit(userId, "ibkr_connect_manual_sync");
    await assertCanWriteCaptainData(userId);

    let connectionId = body.connectionId;
    if (!connectionId && body.accountId) {
      const connection = await getIbkrConnectForAccount(
        userId,
        body.accountId,
        personFilter,
      );
      connectionId = connection?.id;
    }
    if (!connectionId) throw new Error("CONNECTION_NOT_FOUND");

    const sync = await syncIbkrConnection(userId, connectionId);
    return NextResponse.json({ sync, requestId });
  } catch (err) {
    return respondIbkrConnectFailure(err, {
      requestId,
      userId,
      route: "ibkr_connect.sync",
    });
  }
}
