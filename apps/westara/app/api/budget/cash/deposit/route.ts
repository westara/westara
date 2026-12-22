import { NextResponse } from "next/server";
import { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { bookCashDeposit } from "@/lib/captain/budget/budget-cash-deposit";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

/** Portemonnaie S4 deposit picker (flag on; 404 when off). */
const schema = z
  .object({
    budgetTransactionId: z.string().uuid(),
    walletAccountId: z.string().uuid(),
    allowNegative: z.boolean().optional(),
  })
  .strict();

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const body = schema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    return NextResponse.json({
      ok: true,
      ...(await bookCashDeposit(userId, body)),
    });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.deposit",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not book deposit.",
    });
  }
}
