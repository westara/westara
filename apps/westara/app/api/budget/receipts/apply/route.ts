import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { applyAmazonReceiptProposal } from "@/lib/captain/budget/budget-receipt";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetReceiptApplySchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const body = budgetReceiptApplySchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    const result = await applyAmazonReceiptProposal(
      userId,
      body,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, proposal: result });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.receipts.apply",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not apply that receipt.",
    });
  }
}
