import { NextResponse } from "next/server";
import { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { spendCashFromWallet } from "@/lib/captain/budget/budget-cash-spend";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

const postSchema = z
  .object({
    amount: z.number().positive().finite(),
    category: z.string().trim().min(1).max(80),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

/** One Ausgabe. The stand is the ceiling. Flag off → 404. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const body = postSchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    const result = await spendCashFromWallet(
      userId,
      {
        amount: body.amount,
        category: body.category,
        date: body.date,
        notes: body.notes ?? null,
      },
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.spend",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save that expense.",
    });
  }
}
