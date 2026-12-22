import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { bankAisMapSuggestBodySchema } from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { suggestBankAisAccountMap } from "@/lib/captain/bank-ais/bank-ais-service";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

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

  let locale: "en" | "de" = "de";
  try {
    const json: unknown = await request.json();
    const body = bankAisMapSuggestBodySchema.parse(json ?? {});
    if (body.locale) locale = body.locale;
  } catch {
    locale = "de";
  }

  try {
    await assertCanWriteCaptainData(userId);
    const suggestions = await suggestBankAisAccountMap(userId, id, locale);
    return NextResponse.json({ ok: true, suggestions });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.map_suggest",
    });
  }
}
