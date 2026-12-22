import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  getAlertEmailEnabled,
  setAlertEmailEnabled,
} from "@/lib/captain/profile/user-settings";

const bodySchema = z.object({
  alertEmail: z.boolean(),
});

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const alertEmail = await getAlertEmailEnabled(userId);
    return NextResponse.json({ ok: true, alertEmail });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.alerts.get",
      userId,
      requestId,
      fallbackMessage: "Could not load alert settings.",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let alertEmail: boolean;
  try {
    const json: unknown = await request.json();
    alertEmail = bodySchema.parse(json).alertEmail;
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await setAlertEmailEnabled(userId, alertEmail);
    return NextResponse.json({ ok: true, alertEmail });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.alerts.patch",
      userId,
      requestId,
      fallbackMessage: "Could not update alert settings.",
    });
  }
}
