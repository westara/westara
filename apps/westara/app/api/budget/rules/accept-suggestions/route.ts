import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { acceptBudgetRuleSuggestions } from "@/lib/captain/budget/budget-rules-suggest";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { budgetRulesAcceptSuggestionsSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";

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
    const body = budgetRulesAcceptSuggestionsSchema.parse(json);
    // Only persist create/update — skip is client-side filter, but allow empty after filter
    const actionable = body.suggestions.filter((s) => s.action !== "skip");
    if (actionable.length === 0) {
      return NextResponse.json({
        ok: true,
        created: [],
        updated: [],
        skipped: body.suggestions.length,
        applied: 0,
        rules: [],
      });
    }
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY) ?? "me",
    );
    const result = await acceptBudgetRuleSuggestions(
      userId,
      {
        ...body,
        suggestions: actionable,
      },
      personFilter,
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapApiError(err, {
      route: "budget.rules.accept_suggestions",
      userId,
      requestId,
      event: "budget.rules.accept_suggestions_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save suggested rules.",
    });
  }
}
