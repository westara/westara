import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { revalidateFleetBridgeCachesAsync } from "@/lib/captain/fleet/invalidate-fleet-caches";
import {
  getIlliquidEnabled,
  setIlliquidEnabled,
} from "@/lib/captain/profile/user-settings";
import {
  assertUserHasFeature,
  EntitlementError,
  userHasFeature,
} from "@/lib/entitlements/access";
import { entitlementErrorPayload } from "@/lib/entitlements/error-json";
import {
  assertCanWriteCaptainData,
  HouseholdWriteAccessError,
  householdWriteForbiddenJson,
} from "@/lib/household/write-access";

const patchSchema = z.object({
  illiquidEnabled: z.boolean(),
});

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const [illiquidEntitled, illiquidEnabled] = await Promise.all([
      userHasFeature(userId, "illiquid_assets"),
      getIlliquidEnabled(userId),
    ]);
    return NextResponse.json({ ok: true, illiquidEnabled, illiquidEntitled });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.illiquid.get",
      userId,
      requestId,
      fallbackMessage: "Could not load illiquid-assets setting.",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      {
        error: "Invalid illiquid-assets setting.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    await assertUserHasFeature(userId, "illiquid_assets");
    await setIlliquidEnabled(userId, body.illiquidEnabled);
    await revalidateFleetBridgeCachesAsync(userId);
    return NextResponse.json({
      ok: true,
      illiquidEnabled: body.illiquidEnabled,
    });
  } catch (error) {
    if (error instanceof HouseholdWriteAccessError) {
      return householdWriteForbiddenJson(requestId);
    }
    if (error instanceof EntitlementError) {
      return NextResponse.json(entitlementErrorPayload(error), { status: 403 });
    }
    return mapApiError(error, {
      route: "settings.illiquid.patch",
      userId,
      requestId,
      fallbackMessage: "Could not update illiquid-assets setting.",
    });
  }
}
