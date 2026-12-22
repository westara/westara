import { NextResponse } from "next/server";
import type { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { dismissHouseholdWelcome } from "@/lib/household/household-chrome";
import { mapHouseholdMemberRouteError } from "@/lib/household/household-route-errors";
import { householdWelcomeDismissSchema } from "@/lib/validations/household";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof householdWelcomeDismissSchema>;
  try {
    body = householdWelcomeDismissSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      {
        error: "Invalid household.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    await dismissHouseholdWelcome(userId, body.householdId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapHouseholdMemberRouteError(error, {
      requestId,
      userId,
      route: "settings.household.welcome_dismiss",
    });
  }
}
