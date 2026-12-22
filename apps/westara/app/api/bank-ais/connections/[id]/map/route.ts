import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { bankAisMapBodySchema } from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { applyBankAisAccountMap } from "@/lib/captain/bank-ais/bank-ais-service";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  if (!id) {
    return jsonApiError(
      { error: "Missing id", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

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
    const body = bankAisMapBodySchema.parse(json);
    const rows = await applyBankAisAccountMap(userId, id, body.items);
    return NextResponse.json({
      ok: true,
      connections: rows,
      synced: 0,
      created: 0,
      createdIds: [],
    });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.map",
    });
  }
}
