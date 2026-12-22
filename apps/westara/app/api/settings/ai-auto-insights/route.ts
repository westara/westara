import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getXaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration";
import {
  getAiAutoInsightsOff,
  setAiAutoInsightsOff,
} from "@/lib/captain/profile/user-settings";

/**
 * Self-service Art. 21 objection to automatic AI insights.
 * No role restriction: every member (viewer included) objects for their own
 * data. Sibling of `/api/settings/integrations/xai` so the switch never
 * touches key or model settings.
 */
const patchSchema = z.object({ autoInsightsOff: z.boolean() }).strict();

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const autoInsightsOff = await getAiAutoInsightsOff(userId);
    return NextResponse.json({ ok: true, autoInsightsOff });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.ai_auto_insights.get",
      userId,
      requestId,
      fallbackMessage: "Could not load the setting.",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const autoInsightsOff = await setAiAutoInsightsOff(
      userId,
      body.autoInsightsOff,
    );
    const status = await getXaiIntegrationStatus(userId);
    return NextResponse.json({ ok: true, autoInsightsOff, status });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.ai_auto_insights.patch",
      userId,
      requestId,
      fallbackMessage: "Could not save the setting.",
    });
  }
}
