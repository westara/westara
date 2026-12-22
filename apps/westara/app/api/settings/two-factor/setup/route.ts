import { TWO_FACTOR_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  beginCaptainTwoFactorSetup,
  getCaptainEmailForTwoFactor,
  getCaptainTwoFactorStatus,
  userHasCaptainTwoFactorEntitlement,
} from "@/lib/auth/two-factor";
import { EntitlementError } from "@/lib/entitlements/access";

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

    const status = await getCaptainTwoFactorStatus(userId);
    if (status === "enabled") {
      return jsonApiError(
        { error: "Two-factor authentication is already enabled.", requestId },
        409,
      );
    }

    const email = await getCaptainEmailForTwoFactor(userId);
    if (!email) {
      return jsonApiError({ error: "User not found.", requestId }, 404);
    }

    const { otpauthUri } = await beginCaptainTwoFactorSetup({ userId, email });
    return Response.json({ otpauthUri });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.two-factor.setup",
      userId,
      requestId,
      domainMessages: TWO_FACTOR_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not start authenticator setup.",
    });
  }
}
