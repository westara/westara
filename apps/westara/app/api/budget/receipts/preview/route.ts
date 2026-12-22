import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { previewAmazonReceiptMatch } from "@/lib/captain/budget/budget-receipt";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { consumeUserRateLimit } from "@/lib/rate-limit";
import { budgetReceiptPreviewSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const body = budgetReceiptPreviewSchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    await consumeUserRateLimit(userId, "receipt_preview");
    const { proposals } = await previewAmazonReceiptMatch(
      userId,
      body,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({
      ok: true,
      proposals,
      proposal: proposals[0] ?? null,
    });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.receipts.preview",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not match that receipt.",
    });
  }
}
