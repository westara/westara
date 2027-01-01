import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { sovereignAiDisabledJson } from "@/lib/captain/ai/sovereign-ai-guard";
import { askHelpGuide } from "@/lib/captain/help/help-guide-ask";
import { helpGuideAskBodySchema } from "@/lib/captain/help/help-guide-ask-shared";
import { isSovereign } from "@/lib/deployment/mode";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { isRateLimitExceededError } from "@/lib/rate-limit";

export const maxDuration = 30;

/**
 * POST /api/help/ask — question plus matched Help guides.
 * No tenant books and no chat credit.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  if (isSovereign()) return sovereignAiDisabledJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const parsed = helpGuideAskBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid question", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const locale = await resolveRequestLocale();
    const result = await askHelpGuide({
      userId,
      locale,
      question: parsed.data.question,
    });
    return NextResponse.json({ ...result, requestId });
  } catch (err) {
    if (isRateLimitExceededError(err)) {
      return jsonApiError(
        { error: err.message, code: "RATE_LIMITED", requestId },
        429,
      );
    }
    return mapApiError(err, {
      route: "help.guide_ask",
      userId,
      requestId,
      fallbackMessage: "Could not ask the guide",
    });
  }
}
