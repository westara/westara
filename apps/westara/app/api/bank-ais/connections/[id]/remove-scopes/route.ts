import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { removeAggregationScopesSchema } from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";
import { removeBankAisScopes } from "@/lib/captain/bank-ais/bank-ais-remove-scopes";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Drop one or more account types from an existing bank login.
 * The login itself stays. Last remaining type is Bankverbindung entfernen.
 */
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

  const parsed = removeAggregationScopesSchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid scopes", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const result = await removeBankAisScopes(
      userId,
      id,
      parsed.data.scopes,
      personFilterFromRequestUrl(request.url),
      {
        customerIp: getClientIp(request.headers),
        userAgent: request.headers.get("user-agent"),
        requestId,
      },
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.remove_scopes",
    });
  }
}
