import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { refreshBankAisAccountIdentity } from "@/lib/captain/bank-ais/bank-ais-service";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST — best-effort fill empty IBAN / institution on the linked Captain account.
 * Does not pull transactions (use /sync for that).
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

  try {
    await assertCanWriteCaptainData(userId);
    const result = await refreshBankAisAccountIdentity(userId, id);
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.refresh_identity",
    });
  }
}
