import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { unsplitBudgetTransaction } from "@/lib/captain/budget/budget-split";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  try {
    await assertCanWriteCaptainData(userId);
    const row = await unsplitBudgetTransaction(
      userId,
      id,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.transactions.unsplit",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not undo the split.",
    });
  }
}
