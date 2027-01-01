import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  isModelGeneratedSource,
  withAiGeneratedHeader,
} from "@/lib/captain/ai/ai-generated-marking-shared";
import { generateCaptainAiInsights } from "@/lib/captain/ai/ai-insights";
import type { AiInsightsRequest } from "@/lib/captain/ai/ai-insights-shared";
import { sovereignAiDisabledJson } from "@/lib/captain/ai/sovereign-ai-guard";
import { isSovereign } from "@/lib/deployment/mode";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { aiInsightsRequestSchema } from "@/lib/validations";

export const maxDuration = 60;

/** Structured AI insights for Budget, Bridge, or Fleet context. */
export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  if (isSovereign()) return sovereignAiDisabledJson(requestId);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonApiError(
      {
        error: "Invalid request body",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  const parsed = aiInsightsRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonApiError(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid request",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  const request: AiInsightsRequest = parsed.data;
  const locale = await resolveRequestLocale();

  try {
    const result = await generateCaptainAiInsights(userId, request, locale);
    // AI Act Art. 50(2): `true` only when the model wrote the text.
    const aiGenerated = isModelGeneratedSource(result.source);
    return Response.json(
      { insights: result, aiGenerated },
      { headers: withAiGeneratedHeader(aiGenerated) },
    );
  } catch (err) {
    return mapApiError(err, {
      route: "ai.insights",
      userId,
      requestId,
      fallbackMessage: "Could not generate insights",
    });
  }
}
