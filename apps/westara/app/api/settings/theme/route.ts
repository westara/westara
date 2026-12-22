import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  type CaptainTheme,
  setUserTheme,
} from "@/lib/captain/profile/user-settings";
import { setCaptainThemeCookiesOnResponse } from "@/lib/captain/theme/theme-preference";
import { themePatchSchema } from "@/lib/validations";

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let theme: CaptainTheme;
  try {
    const json: unknown = await request.json();
    theme = themePatchSchema.parse(json).theme;
  } catch {
    return jsonApiError(
      { error: "Invalid theme", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await setUserTheme(userId, theme);
    const response = NextResponse.json({ ok: true, theme });
    await setCaptainThemeCookiesOnResponse(response, theme);
    return response;
  } catch (error) {
    return mapApiError(error, {
      route: "settings.theme.patch",
      userId,
      requestId,
      fallbackMessage: "Could not update theme.",
    });
  }
}
