import { NextResponse } from "next/server";
import type { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { captainNeedsName } from "@/lib/captain/profile/name-prompt";
import {
  mapHouseholdInviteRouteError,
  mapHouseholdMemberRouteError,
} from "@/lib/household/household-route-errors";
import { deleteHousehold } from "@/lib/household/member-actions";
import {
  getHouseholdOverview,
  updateHouseholdName,
} from "@/lib/household/overview";
import { logger } from "@/lib/logger";
import {
  deleteHouseholdSchema,
  householdNameSchema,
} from "@/lib/validations/household";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const overview = await getHouseholdOverview(userId);
  if (!overview) {
    return jsonApiError(
      { error: "No household found.", code: "NOT_FOUND", requestId },
      404,
    );
  }

  // The invite says who it is from, so the form asks for a missing name.
  const needsName =
    overview.canInvite &&
    (await captainNeedsName(userId).catch((error: unknown) => {
      logger.warn("settings.household.name_check_failed", {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }));
  return NextResponse.json({ ok: true, overview, needsName });
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof householdNameSchema>;
  try {
    body = householdNameSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      {
        error: "Invalid household name.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  const overview = await getHouseholdOverview(userId);
  if (!overview) {
    return jsonApiError(
      { error: "No household found.", code: "NOT_FOUND", requestId },
      404,
    );
  }

  try {
    await updateHouseholdName(userId, overview.id, body.name);
    const refreshed = await getHouseholdOverview(userId);
    return NextResponse.json({ ok: true, overview: refreshed });
  } catch (error) {
    const code = error instanceof Error ? error.message : "UNKNOWN";
    if (code === "FORBIDDEN") {
      return jsonApiError(
        { error: "Permission denied.", code: "FORBIDDEN", requestId },
        403,
      );
    }
    if (code === "INVALID_NAME") {
      return jsonApiError(
        {
          error: "Invalid household name.",
          code: "INVALID_NAME",
          requestId,
        },
        400,
      );
    }
    return mapHouseholdInviteRouteError(error, {
      requestId,
      userId,
      route: "settings.household.update",
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const overview = await getHouseholdOverview(userId);
  if (!overview) {
    return jsonApiError(
      { error: "No household found.", code: "NOT_FOUND", requestId },
      404,
    );
  }

  let body: z.infer<typeof deleteHouseholdSchema>;
  try {
    body = deleteHouseholdSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      {
        error: "Type the household name to confirm deletion.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    await deleteHousehold({
      actorUserId: userId,
      householdId: overview.id,
      confirmName: body.confirmName,
    });
    return NextResponse.json({ ok: true, redirectTo: "/bridge" });
  } catch (error) {
    return mapHouseholdMemberRouteError(error, {
      requestId,
      userId,
      route: "settings.household.delete",
      fallbackMessage: "Could not delete household.",
    });
  }
}
