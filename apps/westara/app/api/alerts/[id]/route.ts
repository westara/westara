import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { deleteAlert, updateAlert } from "@/lib/captain/alerts";
import { patchAlertSchema } from "@/lib/validations";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;

  try {
    const json: unknown = await request.json();
    const patch = patchAlertSchema.parse(json);
    const updated = await updateAlert(userId, id, patch);
    if (!updated) {
      return jsonApiError(
        { error: "Not found", code: "NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return mapApiError(err, {
      route: "alerts.update",
      userId,
      requestId,
      fallbackMessage: "Could not update alert.",
    });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  try {
    const removed = await deleteAlert(userId, id);
    if (!removed) {
      return jsonApiError(
        { error: "Not found", code: "NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return mapApiError(err, {
      route: "alerts.delete",
      userId,
      requestId,
      fallbackMessage: "Could not delete alert.",
    });
  }
}
