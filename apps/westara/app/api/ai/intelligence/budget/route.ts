import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  isModelGeneratedSource,
  withAiGeneratedHeader,
} from "@/lib/captain/ai/ai-generated-marking-shared";
import { generateBudgetIntelligence } from "@/lib/captain/ai/ai-intelligence-budget";
import { sovereignAiDisabledJson } from "@/lib/captain/ai/sovereign-ai-guard";
import { isSovereign } from "@/lib/deployment/mode";
import { assertBudgetIntelligenceFeature } from "@/lib/entitlements/enforce";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { budgetIntelligenceRequestSchema } from "@/lib/validations";

export const maxDuration = 120;

export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  if (isSovereign()) return sovereignAiDisabledJson(requestId);

  try {
    await assertBudgetIntelligenceFeature(userId);
  } catch (err) {
    return mapApiError(err, {
      route: "ai.intelligence.budget",
      userId,
      requestId,
      fallbackMessage: "Budget AI is not available.",
    });
  }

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

  const parsed = budgetIntelligenceRequestSchema.safeParse(body);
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

  const locale = await resolveRequestLocale();

  try {
    const result = await generateBudgetIntelligence(
      userId,
      parsed.data,
      locale,
    );
    const aiGenerated = isModelGeneratedSource(result.source);
    return Response.json(
      { ok: true, result, aiGenerated },
      { headers: withAiGeneratedHeader(aiGenerated) },
    );
  } catch (err) {
    return mapApiError(err, {
      route: "ai.intelligence.budget",
      userId,
      requestId,
      fallbackMessage: "Analysis failed",
    });
  }
}
