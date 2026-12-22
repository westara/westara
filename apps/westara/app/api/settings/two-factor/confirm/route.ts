import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  completeCaptainTwoFactorSetup,
  getCaptainTwoFactorStatus,
  userHasCaptainTwoFactorEntitlement,
} from "@/lib/auth/two-factor";
import { mintCaptainTwoFactorSessionGrant } from "@/lib/auth/two-factor-session-grant-server";
import {
  assertWithinCaptainTwoFactorRateLimit,
  CaptainTwoFactorRateLimitError,
  captainTwoFactorRetryAfterMinutes,
  clearCaptainTwoFactorAttempts,
  recordCaptainTwoFactorAttempt,
} from "@/lib/auth/two-factor-throttle";
import { EntitlementError } from "@/lib/entitlements/access";
import { captainTotpCodeSchema } from "@/lib/validations/two-factor";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const entitled = await userHasCaptainTwoFactorEntitlement(userId);
    if (!entitled) {
      throw new EntitlementError(
        "FEATURE_LOCKED",
        "Feature not available on your plan: two_factor",
        { feature: "two_factor" },
      );
    }

    await assertWithinCaptainTwoFactorRateLimit("totp_manage", userId);

    const body = await request.json().catch(() => null);
    const parsed = captainTotpCodeSchema.safeParse(body);
    if (!parsed.success) {
      return jsonApiError({ error: "Invalid code", requestId }, 400);
    }

    const status = await getCaptainTwoFactorStatus(userId);
    if (status === "enabled") {
      return jsonApiError(
        { error: "Two-factor authentication is already enabled.", requestId },
        409,
      );
    }
    if (status === "disabled") {
      return jsonApiError(
        { error: "Start authenticator setup first.", requestId },
        400,
      );
    }

    const result = await completeCaptainTwoFactorSetup({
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
    const twoFactorGrant = await mintCaptainTwoFactorSessionGrant(userId);
    return Response.json({
      ok: true,
      recoveryCodes: result.recoveryCodes,
      twoFactorGrant,
    });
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
      route: "settings.two-factor.confirm",
      userId,
      requestId,
      fallbackMessage: "Could not enable authenticator.",
    });
  }
}
