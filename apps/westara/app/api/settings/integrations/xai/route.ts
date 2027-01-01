import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { sovereignAiDisabledJson } from "@/lib/captain/ai/sovereign-ai-guard";
import { getXaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration";
import {
  isValidXaiApiKey,
  isValidXaiModelId,
  type XaiModelId,
} from "@/lib/captain/integrations/xai-integration-shared";
import {
  getXaiIntegrationSettings,
  patchXaiIntegrationSettings,
} from "@/lib/captain/profile/user-settings";
import { isSovereign } from "@/lib/deployment/mode";

const patchSchema = z.object({
  modelOverride: z.string().nullable().optional(),
  apiKey: z.string().nullable().optional(),
});

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const status = await getXaiIntegrationStatus(userId);
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.integrations.xai.get",
      userId,
      requestId,
      fallbackMessage: "Could not load xAI settings.",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  if (isSovereign()) return sovereignAiDisabledJson(requestId);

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
    const current = await getXaiIntegrationSettings(userId);
    const nextOverride =
      body.modelOverride !== undefined
        ? body.modelOverride
        : current.modelOverride;

    if (nextOverride && !isValidXaiModelId(nextOverride)) {
      return jsonApiError(
        { error: "Invalid model", code: "VALIDATION_ERROR", requestId },
        400,
      );
    }

    const nextApiKey =
      body.apiKey !== undefined ? body.apiKey?.trim() || null : current.apiKey;

    if (nextApiKey && !isValidXaiApiKey(nextApiKey)) {
      return jsonApiError(
        {
          error: "Invalid xAI API key — must start with xai-",
          code: "VALIDATION_ERROR",
          requestId,
        },
        400,
      );
    }

    const modelOverride: XaiModelId | null = nextOverride
      ? (nextOverride as XaiModelId)
      : null;

    await patchXaiIntegrationSettings(userId, {
      modelOverride,
      apiKey: nextApiKey,
    });

    const status = await getXaiIntegrationStatus(userId);
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.integrations.xai.patch",
      userId,
      requestId,
      fallbackMessage: "Could not update xAI settings.",
    });
  }
}
