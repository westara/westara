import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  deleteBudgetRule,
  updateBudgetRule,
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
import { budgetRulePatchSchema } from "@/lib/validations";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;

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
    const body = budgetRulePatchSchema.parse(json);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY) ?? "me",
    );
    const result = await updateBudgetRule(userId, id, body, personFilter);
    if (!result) {
      return NextResponse.json(
        { error: "Rule not found.", code: "NOT_FOUND", requestId },
        { status: 404 },
      );
    }
    return NextResponse.json({
      ok: true,
      row: result.row,
      duplicateWarning: duplicateBudgetRuleMessage(result.duplicates),
      duplicates: result.duplicates,
    });
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    return mapApiError(err, {
      route: "budget.rules.update",
      userId,
      requestId,
      event: "budget.rules.update_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update rule.",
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
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY) ?? "me",
    );
    const deleted = await deleteBudgetRule(userId, id, personFilter);
    if (!deleted) {
      return NextResponse.json(
        { error: "Rule not found.", code: "NOT_FOUND", requestId },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    return mapApiError(err, {
      route: "budget.rules.delete",
      userId,
      requestId,
      event: "budget.rules.delete_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not delete rule.",
    });
  }
}
