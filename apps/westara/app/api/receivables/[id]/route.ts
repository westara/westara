import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { deleteAccountSettings } from "@/lib/captain/accounts/accounts-settings-delete";
import { receivablePatchSchema } from "@/lib/captain/receivables/receivable-api-shared";
import { updateReceivable } from "@/lib/captain/receivables/receivables-write";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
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
    const body = receivablePatchSchema.parse(json);
    const updated = await updateReceivable(userId, id, body);
    return NextResponse.json({ ok: true, id: updated.id });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "receivables.patch",
      userId,
      requestId,
      fallbackMessage: "Could not update this receivable.",
    });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const { id } = await context.params;

  try {
    await assertCanWriteCaptainData(userId);
    const result = await deleteAccountSettings(userId, id, undefined, {
      kind: "me",
    });
    if (!result.ok) {
      return jsonApiError(
        {
          error:
            result.reason === "has_data"
              ? "This receivable still has linked records."
              : "Receivable was not found.",
          code:
            result.reason === "has_data"
              ? "RECEIVABLE_HAS_DATA"
              : "RECEIVABLE_NOT_FOUND",
          requestId,
        },
        result.reason === "has_data" ? 409 : 404,
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "receivables.delete",
      userId,
      requestId,
      fallbackMessage: "Could not delete this receivable.",
    });
  }
}
