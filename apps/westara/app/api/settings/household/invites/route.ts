import { NextResponse } from "next/server";
import type { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { mapHouseholdInviteRouteError } from "@/lib/household/household-route-errors";
import {
  createHouseholdInvite,
  listPendingInvites,
} from "@/lib/household/invites";
import { householdInviteSchema } from "@/lib/validations/household";

export async function GET(request: Request) {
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
    const invites = await listPendingInvites(userId, household.id);
    return NextResponse.json({ ok: true, invites });
  } catch (error) {
    return mapHouseholdInviteRouteError(error, {
      requestId,
      userId,
      route: "settings.household.invites.list",
    });
  }
}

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

  let body: z.infer<typeof householdInviteSchema>;
  try {
    body = householdInviteSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      {
        error: "Invalid invite data.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    const result = await createHouseholdInvite({
      actorUserId: userId,
      householdId: household.id,
      email: body.email,
      role: body.role,
    });
    const invites = await listPendingInvites(userId, household.id);
    return NextResponse.json({ ok: true, ...result, invites });
  } catch (error) {
    return mapHouseholdInviteRouteError(error, {
      requestId,
      userId,
      route: "settings.household.invites.create",
    });
  }
}
