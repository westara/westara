import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { applyBudgetRulesBulk } from "@/lib/captain/budget/budget-rules";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { budgetRulesApplyBulkSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const body = budgetRulesApplyBulkSchema.parse(json ?? {});
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY) ?? "me",
    );
    const result = await applyBudgetRulesBulk(userId, body, personFilter);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    return mapApiError(err, {
      route: "budget.rules.apply_bulk",
      userId,
      requestId,
      event: "budget.rules.apply_bulk_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not apply rules to past bookings.",
    });
  }
}
