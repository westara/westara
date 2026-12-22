import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { previewImmerSoOffer } from "@/lib/captain/budget/budget-rules-immer-so";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { budgetImmerSoPreviewSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const json: unknown = await request.json();
    const body = budgetImmerSoPreviewSchema.parse(json);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY) ?? "me",
    );
    const offer = await previewImmerSoOffer(
      userId,
      body.transactionId,
      personFilter,
    );
    return NextResponse.json({ ok: true, offer });
  } catch (err) {
    return mapApiError(err, {
      route: "budget.rules.immer-so.preview",
      userId,
      requestId,
      event: "budget.rules.immer_so_preview_failed",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not prepare the rule offer.",
    });
  }
}
