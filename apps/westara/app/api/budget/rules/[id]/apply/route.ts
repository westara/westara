import { NextResponse } from "next/server";
import type { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { applyBudgetRuleToPastTransactions } from "@/lib/captain/budget/budget-rules";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { budgetRuleApplySchema } from "@/lib/validations";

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

  let body: z.infer<typeof budgetRuleApplySchema> = {};
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const json: unknown = await request.json();
      body = budgetRuleApplySchema.parse(json ?? {});
    } catch (err) {
      return mapApiError(err, {
        route: "budget.rules.apply",
        userId,
        requestId,
        fallbackMessage: "Invalid payload",
      });
    }
  }

  try {
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY) ?? "me",
    );
    const result = await applyBudgetRuleToPastTransactions(
      userId,
      id,
      {
        transactionIds: body.transactionIds,
        fromDate: body.fromDate,
        toDate: body.toDate,
      },
      personFilter,
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapApiError(err, {
      route: "budget.rules.apply",
      userId,
      requestId,
      event: "budget.rules.apply_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not apply rule to past bookings.",
    });
  }
}
