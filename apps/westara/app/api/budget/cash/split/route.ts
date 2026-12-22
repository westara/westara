import { NextResponse } from "next/server";
import { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  cashSplitAppend,
  undoLastCashSplit,
} from "@/lib/captain/budget/budget-cash-split-stack";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetTransactionSplitSchema } from "@/lib/validations";

/** Portemonnaie S3 F5 (flag on; 404 when off): split / undo the last step. */
const postSchema = z
  .object({ budgetTransactionId: z.string().uuid() })
  .and(budgetTransactionSplitSchema);
const undoSchema = z.object({ budgetTransactionId: z.string().uuid() });

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const body = postSchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    const result = await cashSplitAppend(
      userId,
      body.budgetTransactionId,
      {
        mode: body.mode ?? "append",
        parts: body.parts.map((part) => ({
          amount: part.amount,
          category: part.category,
          notes: part.notes ?? null,
        })),
        remainderCategory: body.remainderCategory,
      },
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, legs: result.legs.length });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.split",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not split booking.",
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const body = undoSchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    const result = await undoLastCashSplit(
      userId,
      body.budgetTransactionId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.split.undo",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not undo.",
    });
  }
}
