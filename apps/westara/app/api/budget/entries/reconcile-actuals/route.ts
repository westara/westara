import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { reconcileBudgetActualsForPeriod } from "@/lib/captain/budget/budget-transactions";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const url = new URL(request.url);
  const yearRaw = url.searchParams.get("year");
  const monthRaw = url.searchParams.get("month");
  const year = yearRaw != null ? Number(yearRaw) : undefined;
  const month = monthRaw != null ? Number(monthRaw) : undefined;

  if (year != null && (!Number.isInteger(year) || year < 2000 || year > 2100)) {
    return jsonApiError(
      { error: "Invalid year", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }
  if (month != null && (!Number.isInteger(month) || month < 1 || month > 12)) {
    return jsonApiError(
      { error: "Invalid month", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const result = await reconcileBudgetActualsForPeriod(
      userId,
      year,
      month,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "budget.entries.reconcile_actuals",
      userId,
      requestId,
      fallbackMessage: "Could not reconcile budget actuals.",
    });
  }
}
