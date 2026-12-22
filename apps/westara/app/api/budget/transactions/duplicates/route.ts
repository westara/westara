import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { parseBudgetSpendAccountId } from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import { listBudgetDuplicatePairs } from "@/lib/captain/budget/budget-duplicate-actions";
import { isBudgetIsoDate } from "@/lib/captain/budget/budget-transactions-map-shared";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from")?.trim() ?? "";
  const toExclusive = searchParams.get("toExclusive")?.trim() ?? "";
  if (!isBudgetIsoDate(from) || !isBudgetIsoDate(toExclusive)) {
    return NextResponse.json(
      {
        error: "from and toExclusive must be ISO dates",
        code: "INVALID_DATE",
        requestId,
      },
      { status: 400 },
    );
  }
  if (from >= toExclusive) {
    return NextResponse.json(
      {
        error: "from must be before toExclusive",
        code: "INVALID_DATE",
        requestId,
      },
      { status: 400 },
    );
  }
  const accountId = parseBudgetSpendAccountId(searchParams.get("accountId"));

  try {
    const result = await listBudgetDuplicatePairs(
      userId,
      { from, toExclusive, accountId },
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json(result);
  } catch (error) {
    return mapApiError(error, {
      route: "budget.transactions.duplicates",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not list duplicates.",
    });
  }
}
