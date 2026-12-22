import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import type { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { mapHouseholdInviteRouteError } from "@/lib/household/household-route-errors";
import { acceptHouseholdInvite } from "@/lib/household/invites";
import { householdInviteAcceptSchema } from "@/lib/validations/household";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof householdInviteAcceptSchema>;
  try {
    body = householdInviteAcceptSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid token.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const email = await withServiceDb(async (db) => {
    const [row] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return row?.email ?? null;
  });

  if (!email) {
    return jsonApiError(
      { error: "Account not found.", code: "NOT_FOUND", requestId },
      404,
    );
  }

  try {
    const result = await acceptHouseholdInvite({
      userId,
      userEmail: email,
      token: body.token,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return mapHouseholdInviteRouteError(error, {
      requestId,
      userId,
      route: "household.invites.accept",
    });
  }
}
