import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  createBudgetRule,
  getBudgetRules,
} from "@/lib/captain/budget/budget-rules";
import { duplicateBudgetRuleMessage } from "@/lib/captain/budget/budget-rules-shared";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { budgetRuleCreateSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const personFilter = parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
  const rows = await getBudgetRules(userId, personFilter);
  return NextResponse.json({ ok: true, rows });
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      { status: 400 },
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const body = budgetRuleCreateSchema.parse(json);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const { row, duplicates } = await createBudgetRule(
      userId,
      body,
      personFilter,
    );
    return NextResponse.json(
      {
        ok: true,
        row,
        duplicateWarning: duplicateBudgetRuleMessage(duplicates),
        duplicates,
      },
      { status: 201 },
    );
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    return mapApiError(err, {
      route: "budget.rules.create",
      userId,
      requestId,
      event: "budget.rules.create_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save rule.",
    });
  }
}
