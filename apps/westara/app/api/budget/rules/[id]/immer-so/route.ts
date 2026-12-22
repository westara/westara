import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { immerSoWinnerMismatchCount } from "@/lib/captain/budget/budget-rules-immer-so";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { budgetImmerSoApplySchema } from "@/lib/validations";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  if (!id) {
    return jsonApiError(
      { error: "Missing rule id", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const json: unknown = await request.json();
    const body = budgetImmerSoApplySchema.parse(json);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY) ?? "me",
    );
    const result = await immerSoWinnerMismatchCount(
      userId,
      id,
      body.ownerId,
      body.apply,
      personFilter,
    );
    return NextResponse.json({ ok: true, count: result.count });
  } catch (err) {
    return mapApiError(err, {
      route: "budget.rules.immer-so.apply",
      userId,
      requestId,
      event: "budget.rules.immer_so_apply_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not apply the saved rule.",
    });
  }
}
