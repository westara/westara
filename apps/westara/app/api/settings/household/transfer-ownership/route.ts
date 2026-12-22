import { NextResponse } from "next/server";
import type { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { mapHouseholdMemberRouteError } from "@/lib/household/household-route-errors";
import { transferHouseholdOwnership } from "@/lib/household/member-actions";
import { listHouseholdMembers } from "@/lib/household/members";
import { getHouseholdOverview } from "@/lib/household/overview";
import { transferOwnershipSchema } from "@/lib/validations/household";

export async function POST(request: Request) {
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

  let body: z.infer<typeof transferOwnershipSchema>;
  try {
    body = transferOwnershipSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      {
        error: "Select a valid member.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    await transferHouseholdOwnership({
      actorUserId,
      householdId: household.id,
      newOwnerUserId: body.newOwnerUserId,
    });
    const [members, overview] = await Promise.all([
      listHouseholdMembers(actorUserId, household.id),
      getHouseholdOverview(actorUserId),
    ]);
    return NextResponse.json({ ok: true, members, overview });
  } catch (error) {
    return mapHouseholdMemberRouteError(error, {
      requestId,
      userId: actorUserId,
      route: "settings.household.transfer_ownership",
    });
  }
}
