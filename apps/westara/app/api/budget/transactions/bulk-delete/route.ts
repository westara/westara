import { NextResponse } from "next/server";
import type { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { deleteBudgetTransactionsByIds } from "@/lib/captain/budget/budget-transactions";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetTransactionBulkDeleteSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof budgetTransactionBulkDeleteSchema>;
  try {
    body = budgetTransactionBulkDeleteSchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "budget.transactions.bulk_delete",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const deleted = await deleteBudgetTransactionsByIds(
      userId,
      body.ids,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, deleted });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.transactions.bulk_delete",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not delete transactions.",
    });
  }
}
