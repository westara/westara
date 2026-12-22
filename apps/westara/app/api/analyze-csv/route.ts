import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  isModelGeneratedSource,
  withAiGeneratedHeader,
} from "@/lib/captain/ai/ai-generated-marking-shared";
import { analyzeBankCsv } from "@/lib/captain/ai/bank-csv-analyze";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { analyzeCsvRequestSchema } from "@/lib/validations";

export const maxDuration = 120;

export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        {
          error: "Invalid request body",
          code: "VALIDATION_ERROR",
          requestId,
        },
        { status: 400 },
      );
    }

    const parsed = analyzeCsvRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid request",
          code: "VALIDATION_ERROR",
          requestId,
        },
        { status: 400 },
      );
    }

    await assertCanWriteCaptainData(userId);

    const locale = await resolveRequestLocale();
    const { result, skipReason } = await analyzeBankCsv(
      userId,
      parsed.data,
      locale,
    );
    const aiGenerated = isModelGeneratedSource(result.source);
    return NextResponse.json(
      { ok: true, result, skipReason, aiGenerated },
      { headers: withAiGeneratedHeader(aiGenerated) },
    );
  } catch (err) {
    return mapApiError(err, {
      route: "analyze-csv",
      userId,
      requestId,
      event: "bank_csv.analyze_failed",
      fallbackMessage: "CSV analysis failed",
    });
  }
}
