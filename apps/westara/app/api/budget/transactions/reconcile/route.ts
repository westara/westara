import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { acceptBudgetReconcilePairs } from "@/lib/captain/budget/budget-transactions";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetReconcileAcceptSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const body = await request.json().catch(() => null);
  const parsed = budgetReconcileAcceptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid reconcile payload",
        code: "VALIDATION_ERROR",
        requestId,
      },
      { status: 400 },
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const rows = await acceptBudgetReconcilePairs(userId, parsed.data);
    return NextResponse.json({
      ok: true,
      rows,
      accepted: Math.floor(rows.length / 2),
    });
  } catch (err) {
    return mapApiError(err, {
      route: "budget.transactions.reconcile",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not reconcile transactions",
    });
  }
}
