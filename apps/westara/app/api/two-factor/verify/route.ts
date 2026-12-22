import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  verifyCaptainTwoFactorLogin,
  verifyCaptainTwoFactorLoginRecovery,
} from "@/lib/auth/two-factor";
import { mintCaptainTwoFactorSessionGrant } from "@/lib/auth/two-factor-session-grant-server";
import {
  assertWithinCaptainTwoFactorRateLimit,
  CaptainTwoFactorRateLimitError,
  captainTwoFactorRetryAfterMinutes,
  clearCaptainTwoFactorAttempts,
  recordCaptainTwoFactorAttempt,
} from "@/lib/auth/two-factor-throttle";
import { captainTwoFactorVerifySchema } from "@/lib/validations/two-factor";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId({ allowTwoFactorPending: true });
  if (!userId) return unauthorizedJson(requestId);

  try {
    await assertWithinCaptainTwoFactorRateLimit("totp_verify", userId);
    const body = await request.json().catch(() => null);
    const parsed = captainTwoFactorVerifySchema.safeParse(body);
    if (!parsed.success) {
      return jsonApiError({ error: "Invalid code", requestId }, 400);
    }

    const ok = parsed.data.recovery
      ? await verifyCaptainTwoFactorLoginRecovery({
          userId,
          code: parsed.data.code,
        })
      : await verifyCaptainTwoFactorLogin({
          userId,
          code: parsed.data.code,
        });

    if (!ok) {
      await recordCaptainTwoFactorAttempt(
        parsed.data.recovery ? "totp_recovery" : "totp_verify",
        userId,
      );
      return jsonApiError(
        {
          error: parsed.data.recovery
            ? "Invalid recovery code"
            : "Invalid authenticator code",
          requestId,
        },
        401,
      );
    }

    await clearCaptainTwoFactorAttempts("totp_verify", userId);
    const twoFactorGrant = await mintCaptainTwoFactorSessionGrant(userId);
    return Response.json({ ok: true, twoFactorGrant });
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
      route: "two-factor.verify",
      userId,
      requestId,
      fallbackMessage: "Could not verify authenticator.",
    });
  }
}
