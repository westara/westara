import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { receivablePaymentSchema } from "@/lib/captain/receivables/receivable-api-shared";
import { recordReceivablePayment } from "@/lib/captain/receivables/receivables-write";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const { id } = await context.params;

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
    const body = receivablePaymentSchema.parse(json);
    const result = await recordReceivablePayment(userId, id, body);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "receivables.payment",
      userId,
      requestId,
      fallbackMessage: "Could not record this payment.",
    });
  }
}
