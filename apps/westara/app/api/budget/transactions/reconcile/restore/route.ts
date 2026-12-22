import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { restoreBudgetReconcilePairs } from "@/lib/captain/budget/budget-transactions";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetReconcileRestoreSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const body = await request.json().catch(() => null);
  const parsed = budgetReconcileRestoreSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid reconcile restore payload",
        code: "VALIDATION_ERROR",
        requestId,
      },
      { status: 400 },
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const rows = await restoreBudgetReconcilePairs(userId, parsed.data);
    return NextResponse.json({
      ok: true,
      rows,
      restored: parsed.data.pairIds.length,
    });
  } catch (err) {
    return mapApiError(err, {
      route: "budget.transactions.reconcile.restore",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not undo reconcile",
    });
  }
}
