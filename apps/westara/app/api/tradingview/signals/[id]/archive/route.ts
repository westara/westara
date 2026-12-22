import { NextResponse } from "next/server";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { archiveTradingViewSignal } from "@/lib/captain/tradingview/tradingview-service";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    await assertCanWriteCaptainData(userId);
    const archived = await archiveTradingViewSignal(userId, id);
    if (!archived) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "tradingview.signals.archive",
      userId,
      requestId,
    });
  }
}
