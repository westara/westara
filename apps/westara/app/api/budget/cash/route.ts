import { NextResponse } from "next/server";
import { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  createCashWalletLink,
  loadCashOverview,
  undoCashWalletLink,
} from "@/lib/captain/budget/budget-cash-wallet";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

const createSchema = z
  .object({
    bankAccountId: z.string().uuid(),
    walletName: z.string().trim().max(80).nullable().optional(),
  })
  .strict();

/** Only the link id is read. Any other field the client sends is stripped. */
const undoSchema = z.object({ linkId: z.string().uuid() });

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const overview = await loadCashOverview(
      userId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, overview });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.get",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not load cash.",
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const body = createSchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    const undo = await createCashWalletLink(
      userId,
      body,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, undo });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.create",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not create wallet.",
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
    const result = await undoCashWalletLink(
      userId,
      body,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.undo",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not undo.",
    });
  }
}
