import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { sovereignAiDisabledJson } from "@/lib/captain/ai/sovereign-ai-guard";
import {
  getXaiIntegrationStatus,
  testXaiConnection,
} from "@/lib/captain/integrations/xai-integration";
import { isSovereign } from "@/lib/deployment/mode";
import { consumeUserRateLimit } from "@/lib/rate-limit";

const bodySchema = z.object({
  apiKey: z.string().nullable().optional(),
});

/** Verify xAI API key + credits with a tiny completion (Connection Hub). */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  if (isSovereign()) return sovereignAiDisabledJson(requestId);

  try {
    await consumeUserRateLimit(userId, "grok_test");

    let draftKey: string | null | undefined;
    try {
      const body = bodySchema.parse(await request.json().catch(() => ({})));
      draftKey = body.apiKey;
    } catch {
      return jsonApiError(
        { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
        400,
      );
    }

    const result = await testXaiConnection(userId, draftKey);
    const status = await getXaiIntegrationStatus(userId);

    return NextResponse.json({
      ok: result.ok,
      result,
      status,
    });
  } catch (error) {
    return mapApiError(error, {
      route: "test-grok",
      userId,
      requestId,
      fallbackMessage: "Could not test xAI connection.",
    });
  }
}
