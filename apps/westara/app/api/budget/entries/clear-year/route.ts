import { NextResponse } from "next/server";
import type { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getBudgetRows } from "@/lib/captain/budget";
import { clearBudgetPlannedYear } from "@/lib/captain/budget/budget-clear-year";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetEntryClearYearSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof budgetEntryClearYearSchema>;
  try {
    body = budgetEntryClearYearSchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "budget.entries.clear_year",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = personFilterFromRequestUrl(request.url);
    const cleared = await clearBudgetPlannedYear(
      userId,
      body.year,
      personFilter,
    );
    const rows = await getBudgetRows(userId, personFilter);
    return NextResponse.json({ ok: true, cleared, rows });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.entries.clear_year",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not clear the year plan.",
    });
  }
}
