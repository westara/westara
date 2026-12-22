import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { listTradingViewSignals } from "@/lib/captain/tradingview/tradingview-service";

export const dynamic = "force-dynamic";

const listQuerySchema = z.object({
  symbol: z.string().trim().max(32).optional(),
  holdingId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const url = new URL(request.url);
  const symbol = url.searchParams.get("symbol") ?? undefined;
  const holdingId = url.searchParams.get("holdingId") ?? undefined;
  const limit = url.searchParams.get("limit") ?? undefined;
  const parsed = listQuerySchema.safeParse({
    ...(symbol ? { symbol } : {}),
    ...(holdingId ? { holdingId } : {}),
    ...(limit ? { limit } : {}),
  });
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid input", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const signals = await listTradingViewSignals(userId, parsed.data);
    return NextResponse.json({ signals });
  } catch (error) {
    return mapApiError(error, {
      route: "tradingview.signals.list",
      userId,
      requestId,
    });
  }
}
