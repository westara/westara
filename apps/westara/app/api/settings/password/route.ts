import { NextResponse } from "next/server";

import {
  PASSWORD_DOMAIN_ERROR_MAP,
  TWO_FACTOR_DOMAIN_ERROR_MAP,
} from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  changeCaptainPassword,
  setOrReplaceCaptainPasswordWithoutCurrent,
} from "@/lib/auth/account-security";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { recentPersonProof } from "@/lib/auth/passkey-step-up";
import { sessionAllowsPasswordReplaceWithoutCurrent } from "@/lib/auth/password-session-strength-shared";
import { getApiUserId, getSession } from "@/lib/auth/session";
import { assertCaptainTwoFactorProof } from "@/lib/auth/two-factor";
import { consumeUserRateLimit } from "@/lib/rate-limit";
import { passwordChangeSchema, passwordSetSchema } from "@/lib/validations";

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const session = await getSession();
  const allowReplace = sessionAllowsPasswordReplaceWithoutCurrent({
    provider: session?.signInProvider,
    signInAtMs: session?.signInAt,
    nowMs: Date.now(),
  });

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const isSetOnly =
    typeof json === "object" &&
    json !== null &&
    "newPassword" in json &&
    !("currentPassword" in json);

  try {
    await consumeUserRateLimit(userId, "password_change");
    if (isSetOnly) {
      const parsed = passwordSetSchema.parse(json);
      if (parsed.newPassword !== parsed.confirmPassword) {
        return jsonApiError(
          {
            error: "New passwords do not match.",
            code: "VALIDATION_ERROR",
            requestId,
          },
          400,
        );
      }
      await assertCaptainTwoFactorProof({
        userId,
        code: parsed.totpCode,
        recovery: parsed.totpRecovery,
      });
      await setOrReplaceCaptainPasswordWithoutCurrent(
        userId,
        parsed.newPassword,
        {
          person: recentPersonProof({ userId, session }),
          allowReplace,
        },
      );
    } else {
      const parsed = passwordChangeSchema.parse(json);
      if (parsed.newPassword !== parsed.confirmPassword) {
        return jsonApiError(
          {
            error: "New passwords do not match.",
            code: "VALIDATION_ERROR",
            requestId,
          },
          400,
        );
      }
      await assertCaptainTwoFactorProof({
        userId,
        code: parsed.totpCode,
        recovery: parsed.totpRecovery,
      });
      await changeCaptainPassword(
        userId,
        parsed.currentPassword,
        parsed.newPassword,
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.password.patch",
      userId,
      requestId,
      domainMessages: {
        ...PASSWORD_DOMAIN_ERROR_MAP,
        ...TWO_FACTOR_DOMAIN_ERROR_MAP,
      },
      fallbackMessage: "Could not update password.",
    });
  }
}
