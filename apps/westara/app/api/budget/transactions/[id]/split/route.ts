import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  getBudgetSplitGroup,
  isActualsSplitEnabled,
  splitBudgetTransaction,
} from "@/lib/captain/budget/budget-split";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetTransactionSplitSchema } from "@/lib/validations";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  try {
    const group = await getBudgetSplitGroup(
      userId,
      id,
      personFilterFromRequestUrl(request.url),
    );
    if (!group) {
      return NextResponse.json(
        { error: "Transaction not found", code: "NOT_FOUND", requestId },
        { status: 404 },
      );
    }
    return NextResponse.json({
      ok: true,
      enabled: isActualsSplitEnabled(),
      identity: group.identity,
      legs: group.legs,
    });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.transactions.split.get",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not load split.",
    });
  }
}

export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  try {
    const body = budgetTransactionSplitSchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    const result = await splitBudgetTransaction(
      userId,
      id,
      body,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({
      ok: true,
      identity: result.identity,
      legs: result.legs,
    });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.transactions.split",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not split booking.",
    });
  }
}
