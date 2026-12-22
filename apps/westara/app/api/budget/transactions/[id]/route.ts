import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  deleteBudgetTransaction,
  getBudgetTransaction,
  updateBudgetTransaction,
} from "@/lib/captain/budget/budget-transactions";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetTransactionPatchSchema } from "@/lib/validations";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  const personFilter = parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
  const row = await getBudgetTransaction(userId, id, personFilter);
  if (!row) {
    return NextResponse.json(
      { error: "Transaction not found", code: "NOT_FOUND", requestId },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true, row });
}

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;

  try {
    const patch = budgetTransactionPatchSchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const row = await updateBudgetTransaction(userId, id, patch, personFilter);
    if (!row) {
      return NextResponse.json(
        { error: "Transaction not found", code: "NOT_FOUND", requestId },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.transactions.update",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update transaction.",
    });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const deleted = await deleteBudgetTransaction(userId, id, personFilter);
    if (!deleted) {
      return NextResponse.json(
        { error: "Transaction not found", code: "NOT_FOUND", requestId },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, row: deleted });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.transactions.delete",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not delete transaction.",
    });
  }
}
