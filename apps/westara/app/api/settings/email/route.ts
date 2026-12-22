import { NextResponse } from "next/server";

import {
  EMAIL_DOMAIN_ERROR_MAP,
  TWO_FACTOR_DOMAIN_ERROR_MAP,
} from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { changeCaptainEmail } from "@/lib/auth/account-security";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { assertCaptainTwoFactorProof } from "@/lib/auth/two-factor";
import { consumeUserRateLimit } from "@/lib/rate-limit";
import { emailChangeSchema } from "@/lib/validations";

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: ReturnType<typeof emailChangeSchema.parse>;
  try {
    const json: unknown = await request.json();
    body = emailChangeSchema.parse(json);
  } catch {
    return jsonApiError(
      { error: "Invalid email data.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "email_change");
    await assertCaptainTwoFactorProof({
      userId,
      code: body.totpCode,
      recovery: body.totpRecovery,
    });
    const result = await changeCaptainEmail(
      userId,
      body.currentPassword,
      body.newEmail,
    );
    return NextResponse.json({ ok: true, email: result.email });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.email.patch",
      userId,
      requestId,
      domainMessages: {
        ...EMAIL_DOMAIN_ERROR_MAP,
        ...TWO_FACTOR_DOMAIN_ERROR_MAP,
      },
      fallbackMessage: "Could not update email.",
    });
  }
}
