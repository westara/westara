import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { mapHouseholdMemberRouteError } from "@/lib/household/household-route-errors";
import { leaveHousehold } from "@/lib/household/member-actions";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const household = await getHouseholdForDataScope(userId);
  if (!household) {
    return jsonApiError(
      { error: "No household found.", code: "NOT_FOUND", requestId },
      404,
    );
  }

  try {
    await leaveHousehold({ userId, householdId: household.id });
    return NextResponse.json({ ok: true, redirectTo: "/bridge" });
  } catch (error) {
    return mapHouseholdMemberRouteError(error, {
      requestId,
      userId,
      route: "settings.household.leave",
    });
  }
}
