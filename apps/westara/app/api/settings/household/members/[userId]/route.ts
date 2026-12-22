import { NextResponse } from "next/server";
import type { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { mapHouseholdMemberRouteError } from "@/lib/household/household-route-errors";
import {
  removeHouseholdMember,
  updateHouseholdMemberRole,
} from "@/lib/household/member-actions";
import { listHouseholdMembers } from "@/lib/household/members";
import { householdMemberRoleSchema } from "@/lib/validations/household";

type RouteContext = { params: Promise<{ userId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const actorUserId = await getApiUserId();
  if (!actorUserId) return unauthorizedJson(requestId);

  const household = await getHouseholdForDataScope(actorUserId);
  if (!household) {
    return jsonApiError(
      { error: "No household found.", code: "NOT_FOUND", requestId },
      404,
    );
  }

  const { userId: targetUserId } = await context.params;

  let body: z.infer<typeof householdMemberRoleSchema>;
  try {
    body = householdMemberRoleSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid role.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await updateHouseholdMemberRole({
      actorUserId,
      householdId: household.id,
      targetUserId,
      role: body.role,
    });
    const members = await listHouseholdMembers(actorUserId, household.id);
    return NextResponse.json({ ok: true, members });
  } catch (error) {
    return mapHouseholdMemberRouteError(error, {
      requestId,
      userId: actorUserId,
      route: "settings.household.members.update",
    });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const actorUserId = await getApiUserId();
  if (!actorUserId) return unauthorizedJson(requestId);

  const household = await getHouseholdForDataScope(actorUserId);
  if (!household) {
    return jsonApiError(
      { error: "No household found.", code: "NOT_FOUND", requestId },
      404,
    );
  }

  const { userId: targetUserId } = await context.params;

  try {
    await removeHouseholdMember({
      actorUserId,
      householdId: household.id,
      targetUserId,
    });
    const members = await listHouseholdMembers(actorUserId, household.id);
    return NextResponse.json({ ok: true, members });
  } catch (error) {
    return mapHouseholdMemberRouteError(error, {
      requestId,
      userId: actorUserId,
      route: "settings.household.members.remove",
    });
  }
}
