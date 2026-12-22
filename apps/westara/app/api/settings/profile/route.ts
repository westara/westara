import { NextResponse } from "next/server";
import type { z } from "zod";

import { PROFILE_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getCaptainProfile, updateCaptainProfile } from "@/lib/captain/profile";
import { setCaptainThemeCookiesOnResponse } from "@/lib/captain/theme/theme-preference";
import { profilePatchSchema } from "@/lib/validations";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const profile = await getCaptainProfile(userId);
    return NextResponse.json({ ok: true, profile });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.profile.get",
      userId,
      requestId,
      domainMessages: PROFILE_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not load profile.",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof profilePatchSchema>;
  try {
    const json: unknown = await request.json();
    body = profilePatchSchema.parse(json);
  } catch {
    return jsonApiError(
      { error: "Invalid profile data.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  if (Object.keys(body).length === 0) {
    return jsonApiError(
      { error: "Nothing to update.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await updateCaptainProfile(userId, body);
    // Fresh read: unstable_cache can still serve the pre-write snapshot in the
    // same request even after revalidateTag — client must not re-apply stale name.
    const profile = await getCaptainProfile(userId, { fresh: true });
    const response = NextResponse.json({ ok: true, profile });
    if (body.theme) {
      await setCaptainThemeCookiesOnResponse(response, body.theme);
    }
    return response;
  } catch (error) {
    return mapApiError(error, {
      route: "settings.profile.patch",
      userId,
      requestId,
      domainMessages: PROFILE_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update profile.",
    });
  }
}
