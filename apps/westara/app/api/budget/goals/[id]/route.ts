import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { savingsGoalWriteSchema } from "@/lib/captain/budget/savings-goal-api-shared";
import {
  deleteSavingsGoal,
  updateSavingsGoal,
} from "@/lib/captain/budget/savings-goals";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const { id } = await context.params;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const body = savingsGoalWriteSchema.parse(json);
    const updated = await updateSavingsGoal(userId, id, body);
    return NextResponse.json({ ok: true, id: updated.id });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "budget.goals.update",
      userId,
      requestId,
      fallbackMessage: "Could not save this savings goal.",
    });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const { id } = await context.params;

  try {
    await assertCanWriteCaptainData(userId);
    await deleteSavingsGoal(userId, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "budget.goals.delete",
      userId,
      requestId,
      fallbackMessage: "Could not delete this savings goal.",
    });
  }
}
