import { NextResponse } from "next/server";
import type { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { migrateBudgetLineClassification } from "@/lib/captain/budget";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetEntryReclassifySchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof budgetEntryReclassifySchema>;
  try {
    body = budgetEntryReclassifySchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "budget.entries.reclassify",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const result = await migrateBudgetLineClassification(
      userId,
      body.year,
      {
        category: body.category,
        flow: body.flow,
        entryKind: body.entryKind,
        recurrence: body.recurrence,
      },
      body.newKind,
      body.newRecurrence,
      body.scope,
      body.month,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.entries.reclassify",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not reclassify budget line.",
    });
  }
}
