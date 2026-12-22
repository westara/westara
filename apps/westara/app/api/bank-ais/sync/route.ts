import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  AIS_HOLEN_SYNC_BATCH_MAX,
  resolveBankAisSyncConnectionIds,
} from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { syncBankAisConnections } from "@/lib/captain/bank-ais/bank-ais-sync-batch";
import { syncBankAisConnection } from "@/lib/captain/bank-ais/bank-ais-sync-service";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z
  .object({
    connectionId: z.string().uuid().optional(),
    connectionIds: z
      .array(z.string().uuid())
      .min(1)
      .max(AIS_HOLEN_SYNC_BATCH_MAX)
      .optional(),
    /** One linked cash account. Never a batch and never cron. */
    earlier: z.literal(true).optional(),
  })
  .strict()
  .refine(
    (body) =>
      Boolean(
        body.connectionId?.trim() || (body.connectionIds?.length ?? 0) > 0,
      ),
    { message: "connectionId required" },
  )
  .refine(
    (body) =>
      !body.earlier ||
      (Boolean(body.connectionId?.trim()) &&
        (body.connectionIds?.length ?? 0) === 0),
    { message: "earlier bookings need one connection" },
  );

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

  try {
    await assertCanWriteCaptainData(userId);
    const body = bodySchema.parse(json);
    const ids = resolveBankAisSyncConnectionIds(body);
    const personFilter = personFilterFromRequestUrl(request.url);
    const customerIp = getClientIp(request.headers);
    const userAgent = request.headers.get("user-agent");
    if (ids.length === 1) {
      const connectionId = ids[0];
      if (!connectionId) {
        return jsonApiError(
          { error: "Missing id", code: "VALIDATION_ERROR", requestId },
          400,
        );
      }
      const result = await syncBankAisConnection(
        userId,
        connectionId,
        personFilter,
        customerIp,
        { userAgent, earlierBookings: body.earlier === true },
      );
      return NextResponse.json({ ok: true, ...result });
    }
    const results = await syncBankAisConnections(
      userId,
      ids,
      personFilter,
      customerIp,
      { userAgent },
    );
    return NextResponse.json({ ok: true, results });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.sync",
    });
  }
}
