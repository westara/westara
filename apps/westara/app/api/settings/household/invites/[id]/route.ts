import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { mapHouseholdInviteRouteError } from "@/lib/household/household-route-errors";
import {
  listPendingInvites,
  revokeHouseholdInvite,
} from "@/lib/household/invites";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: RouteContext) {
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

  const { id } = await context.params;

  try {
    await revokeHouseholdInvite(userId, household.id, id);
    const invites = await listPendingInvites(userId, household.id);
    return NextResponse.json({ ok: true, invites });
  } catch (error) {
    return mapHouseholdInviteRouteError(error, {
      requestId,
      userId,
      route: "settings.household.invites.revoke",
    });
  }
}
