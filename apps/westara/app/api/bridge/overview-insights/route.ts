import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { writeOverviewFactStates } from "@/lib/captain/ai/overview-insight-states";
import { overviewInsightStateBodySchema } from "@/lib/validations/overview-insights";

/**
 * POST /api/bridge/overview-insights — Übersicht fact state for the session
 * user only (seen / move to B1 line / hide 14 days). Ids only, no values.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid request body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }
  const parsed = overviewInsightStateBodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid request", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const states = await writeOverviewFactStates(userId, parsed.data.scopeKey, {
      action: parsed.data.action,
      factIds: parsed.data.factIds,
    });
    return NextResponse.json({ ok: true, states });
  } catch (error) {
    return mapApiError(error, {
      route: "bridge.overview_insights.post",
      userId,
      requestId,
      fallbackMessage: "Could not save.",
    });
  }
}
