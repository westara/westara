import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { testBudgetRule } from "@/lib/captain/budget/budget-rules";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { budgetRuleTestSchema } from "@/lib/validations";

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
    const body = budgetRuleTestSchema.parse(json);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY) ?? "me",
    );
    const result = await testBudgetRule(userId, body, personFilter);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapApiError(err, {
      route: "budget.rules.test",
      userId,
      requestId,
      fallbackMessage: "Could not test rule.",
    });
  }
}
