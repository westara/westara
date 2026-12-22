import { NextResponse } from "next/server";
import type { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { deleteBudgetEntry, updateBudgetEntry } from "@/lib/captain/budget";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetEntryPatchSchema } from "@/lib/validations";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;

  let patch: z.infer<typeof budgetEntryPatchSchema>;
  try {
    patch = budgetEntryPatchSchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "budget.entries.update",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const entry = await updateBudgetEntry(
      userId,
      id,
      patch,
      personFilterFromRequestUrl(request.url),
    );
    if (!entry) {
      return jsonApiError(
        { error: "Entry not found", code: "ENTRY_NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json({ ok: true, entry });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.entries.update",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update budget entry.",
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
    const deleted = await deleteBudgetEntry(
      userId,
      id,
      personFilterFromRequestUrl(request.url),
    );
    if (!deleted) {
      return jsonApiError(
        { error: "Entry not found", code: "ENTRY_NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.entries.delete",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not delete budget entry.",
    });
  }
}
