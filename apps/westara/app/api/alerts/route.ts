import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { createAlert, getAlertRows } from "@/lib/captain/alerts";
import { createAlertSchema } from "@/lib/validations";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const rows = await getAlertRows(userId);
  return NextResponse.json({ rows });
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const json: unknown = await request.json();
    const body = createAlertSchema.parse(json);
    const row = await createAlert(userId, body);
    return NextResponse.json({ row }, { status: 201 });
  } catch (err) {
    return mapApiError(err, {
      route: "alerts.create",
      userId,
      requestId,
      fallbackMessage: "Could not create alert.",
    });
  }
}
