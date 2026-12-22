import { NextResponse } from "next/server";
import type { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { assignBudgetTransactionsToAccount } from "@/lib/captain/budget/budget-transactions-bulk-assign";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetTransactionBulkAssignSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof budgetTransactionBulkAssignSchema>;
  try {
    body = budgetTransactionBulkAssignSchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "budget.transactions.bulk_assign",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const assigned = await assignBudgetTransactionsToAccount(
      userId,
      body.ids,
      body.accountId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, assigned });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.transactions.bulk_assign",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not assign transactions.",
    });
  }
}
