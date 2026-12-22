import { NextResponse } from "next/server";
import type { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { createBudgetEntry, getBudgetRows } from "@/lib/captain/budget";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetEntryCreateSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const rows = await getBudgetRows(
    userId,
    personFilterFromRequestUrl(request.url),
  );
  return NextResponse.json({ ok: true, rows });
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof budgetEntryCreateSchema>;
  try {
    body = budgetEntryCreateSchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "budget.entries.create",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const entry = await createBudgetEntry(
      userId,
      body,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, entry }, { status: 201 });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.entries.create",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not create budget entry.",
    });
  }
}
