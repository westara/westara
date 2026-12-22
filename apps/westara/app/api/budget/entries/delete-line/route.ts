import { NextResponse } from "next/server";
import type { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { deleteBudgetPlannedLine } from "@/lib/captain/budget";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetEntryDeleteLineSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof budgetEntryDeleteLineSchema>;
  try {
    body = budgetEntryDeleteLineSchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "budget.entries.delete_line",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const deleted = await deleteBudgetPlannedLine(
      userId,
      body,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, deleted });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.entries.delete_line",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not remove plan line.",
    });
  }
}
