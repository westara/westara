import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  isModelGeneratedSource,
  withAiGeneratedHeader,
} from "@/lib/captain/ai/ai-generated-marking-shared";
import {
  generateStockIntelligence,
  StockIntelligenceGenerateError,
} from "@/lib/captain/ai/ai-intelligence-stock";
import { classifyAiStreamError } from "@/lib/captain/ai/ai-stream-error";
import { sovereignAiDisabledJson } from "@/lib/captain/ai/sovereign-ai-guard";
import type { XaiErrorKind } from "@/lib/captain/integrations/xai-integration-shared";
import { radarPreviewForbiddenResponse } from "@/lib/captain/radar/radar-preview-access";
import { isSovereign } from "@/lib/deployment/mode";
import { EntitlementError } from "@/lib/entitlements/access";
import {
  assertStockIntelligenceFeature,
  entitlementHttpStatus,
} from "@/lib/entitlements/enforce";
import { entitlementErrorPayload } from "@/lib/entitlements/error-json";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { reportException } from "@/lib/observability/report-exception";
import { stockIntelligenceRequestSchema } from "@/lib/validations";

export const maxDuration = 120;

function stockIntelligenceHttpStatus(kind: XaiErrorKind): number {
  if (
    kind === "no_key" ||
    kind === "plan_locked" ||
    kind === "household_required"
  ) {
    return 403;
  }
  if (
    kind === "daily_cap" ||
    kind === "monthly_cap" ||
    kind === "monthly_limit" ||
    kind === "monthly_limit_household" ||
    kind === "rate_limit" ||
    kind === "no_credits"
  ) {
    return 429;
  }
  if (kind === "invalid_key" || kind === "forbidden") {
    return 403;
  }
  return 502;
}

function stockJson(
  body: Record<string, unknown>,
  status: number,
  requestId: string,
  aiGenerated?: boolean,
) {
  const headers =
    aiGenerated === undefined
      ? new Headers()
      : withAiGeneratedHeader(aiGenerated);
  headers.set("Content-Type", "application/json");
  headers.set(REQUEST_ID_HEADER, requestId);
  return new Response(JSON.stringify({ ...body, requestId }), {
    status,
    headers,
  });
}

export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  if (isSovereign()) return sovereignAiDisabledJson(requestId);

  // War Room is Radar staff-preview only while the surface is coming soon.
  const forbidden = await radarPreviewForbiddenResponse(userId, requestId);
  if (forbidden) return forbidden;

  // War Room / watchlist pulse share chat help (`ai_chat`) — not Budget AI.
  // Radar Scan tab is separate (local RSI/MACD momentum, no Grok).
  try {
    await assertStockIntelligenceFeature(userId);
  } catch (err) {
    if (err instanceof EntitlementError) {
      const payload = entitlementErrorPayload(err);
      return stockJson(payload, entitlementHttpStatus(err), requestId);
    }
    return mapApiError(err, {
      route: "ai.intelligence.stock",
      userId,
      requestId,
      fallbackMessage: "War Room is not available.",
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

  const parsed = stockIntelligenceRequestSchema.safeParse(body);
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

  try {
    const locale = await resolveRequestLocale();
    const results = await generateStockIntelligence(
      userId,
      parsed.data,
      locale,
    );
    const aiGenerated = results.some((r) => isModelGeneratedSource(r.source));
    return stockJson(
      { ok: true, results, aiGenerated },
      200,
      requestId,
      aiGenerated,
    );
  } catch (err) {
    if (err instanceof EntitlementError) {
      const payload = entitlementErrorPayload(err);
      return stockJson(payload, entitlementHttpStatus(err), requestId);
    }
    if (err instanceof StockIntelligenceGenerateError) {
      return stockJson(
        { error: err.message, errorKind: err.kind },
        stockIntelligenceHttpStatus(err.kind),
        requestId,
      );
    }
    const kind = classifyAiStreamError(err);
    const status = stockIntelligenceHttpStatus(kind);
    if (status >= 500) {
      reportException(err, {
        requestId,
        route: "ai.intelligence.stock",
        userId,
        tags: { event: "ai.intelligence.stock.failed", kind },
      });
    }
    const message = err instanceof Error ? err.message : "Analysis failed";
    return stockJson({ error: message, errorKind: kind }, status, requestId);
  }
}
