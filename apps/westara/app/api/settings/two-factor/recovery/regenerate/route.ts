import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { regenerateCaptainRecoveryCodes } from "@/lib/auth/two-factor";
import {
  assertWithinCaptainTwoFactorRateLimit,
  CaptainTwoFactorRateLimitError,
  captainTwoFactorRetryAfterMinutes,
  clearCaptainTwoFactorAttempts,
  recordCaptainTwoFactorAttempt,
} from "@/lib/auth/two-factor-throttle";
import { captainTotpCodeSchema } from "@/lib/validations/two-factor";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await assertWithinCaptainTwoFactorRateLimit("totp_manage", userId);
    const body = await request.json().catch(() => null);
    const parsed = captainTotpCodeSchema.safeParse(body);
    if (!parsed.success) {
      return jsonApiError({ error: "Invalid code", requestId }, 400);
    }

    const result = await regenerateCaptainRecoveryCodes({
      userId,
      code: parsed.data.code,
    });
    if (!result.ok) {
      await recordCaptainTwoFactorAttempt("totp_manage", userId);
      return jsonApiError(
        { error: "Invalid authenticator code", requestId },
        401,
      );
    }

    await clearCaptainTwoFactorAttempts("totp_manage", userId);
    return Response.json({ ok: true, recoveryCodes: result.recoveryCodes });
  } catch (error) {
    if (error instanceof CaptainTwoFactorRateLimitError) {
      const minutes = captainTwoFactorRetryAfterMinutes(error);
      return jsonApiError(
        {
          error: `Too many attempts. Try again in ${minutes} minute(s).`,
          code: "RATE_LIMITED",
          requestId,
        },
        429,
      );
    }
    return mapApiError(error, {
      route: "settings.two-factor.recovery.regenerate",
      userId,
      requestId,
      fallbackMessage: "Could not regenerate recovery codes.",
    });
  }
}
