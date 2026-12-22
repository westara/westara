import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { loadCashArrivalTape } from "@/lib/captain/budget/budget-cash-tape";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";

/** Verlauf of one Portemonnaie. Flag off → 404. No payees. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const entries = await loadCashArrivalTape(
      userId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, entries });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.tape",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not load cash history.",
    });
  }
}
