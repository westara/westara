import { NextResponse } from "next/server";
import { z } from "zod";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  autoBookOpenCashWithdrawals,
  getCashToggleSettings,
  setCashAutoCategory,
} from "@/lib/captain/budget/budget-cash-auto-book";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

const patchSchema = z
  .object({
    autoCategory: z.boolean(),
  })
  .strict();

/** The actor's Bargeld settings (own row only). */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    return NextResponse.json({
      ok: true,
      ...(await getCashToggleSettings(userId)),
    });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.settings.get",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not load cash settings.",
    });
  }
}

/** Toggle auto-category. Turning it ON books open withdrawals right away. */
export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const body = patchSchema.parse(await request.json());
    await assertCanWriteCaptainData(userId);
    await setCashAutoCategory(userId, body.autoCategory);
    const { booked } = body.autoCategory
      ? await autoBookOpenCashWithdrawals(userId)
      : { booked: 0 };
    return NextResponse.json({
      ok: true,
      ...(await getCashToggleSettings(userId)),
      booked,
    });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.settings.patch",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save cash settings.",
    });
  }
}

/** Book newly arrived open withdrawals (no-op while the setting is OFF). */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await assertCanWriteCaptainData(userId);
    return NextResponse.json({
      ok: true,
      ...(await autoBookOpenCashWithdrawals(userId)),
    });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.cash.settings.autobook",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not book cash.",
    });
  }
}
