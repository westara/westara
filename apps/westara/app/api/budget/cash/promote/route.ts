import { NextResponse } from "next/server";
import { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { promoteCashAccountToPortemonnaie } from "@/lib/captain/budget/budget-cash-wallet";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

const bodySchema = z.object({ accountId: z.string().uuid() }).strict();

/** Flag one Bargeld account as this member's Portemonnaie. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const body = bodySchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    await promoteCashAccountToPortemonnaie(
      userId,
      body.accountId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.promote",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not make that account the wallet.",
    });
  }
}
