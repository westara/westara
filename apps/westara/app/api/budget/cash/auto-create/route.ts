import { NextResponse } from "next/server";
import { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { dismissCashExplainer } from "@/lib/captain/budget/budget-cash-auto-create";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

/** Dismiss the first explainer (flag on; 404 when off). */
const dismissSchema = z.object({ walletAccountId: z.string().uuid() });

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const body = dismissSchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    await dismissCashExplainer(userId, body.walletAccountId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.explainer.dismiss",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save.",
    });
  }
}
