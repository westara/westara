import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import {
  completeBankAisRequisition,
  listBankAisConnections,
} from "@/lib/captain/bank-ais/bank-ais-service";
import { parseBankAisAddForm } from "@/lib/captain/bank-ais/bank-ais-shared";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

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

  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = personFilterFromRequestUrl(request.url);
    const rows = await completeBankAisRequisition(
      userId,
      id,
      { customerIp: getClientIp(request.headers) },
      personFilter,
    );
    const fresh = await listBankAisConnections(userId, personFilter);
    const byId = new Map(fresh.map((row) => [row.id, row]));
    const connections = rows.map((row) => byId.get(row.id) ?? row);
    const link =
      connections
        .map((row) => parseBankAisAddForm(row.lastError))
        .find(Boolean) ?? null;
    return NextResponse.json({
      ok: true,
      connections,
      synced: 0,
      createdIds: [] as string[],
      link,
    });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.complete",
    });
  }
}
