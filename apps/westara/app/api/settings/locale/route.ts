import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { setUserLocale } from "@/lib/captain/profile/user-settings";
import type { CaptainLocale } from "@/lib/i18n/config";
import { setCaptainLocaleCookiesOnResponse } from "@/lib/i18n/locale-preference";
import { localePatchSchema } from "@/lib/validations";

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let locale: CaptainLocale;
  try {
    const json: unknown = await request.json();
    locale = localePatchSchema.parse(json).locale;
  } catch {
    return jsonApiError(
      { error: "Invalid locale", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await setUserLocale(userId, locale);
    const response = NextResponse.json({ ok: true, locale });
    await setCaptainLocaleCookiesOnResponse(response, locale);
    return response;
  } catch (error) {
    return mapApiError(error, {
      route: "settings.locale.patch",
      userId,
      requestId,
      fallbackMessage: "Could not update locale.",
    });
  }
}
