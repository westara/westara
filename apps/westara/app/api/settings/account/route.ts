import { NextResponse } from "next/server";
import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { publicApiErrorMessage } from "@/lib/api-error";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { assertCaptainTwoFactorProof } from "@/lib/auth/two-factor";
import {
  deleteCaptainAccount,
  mapCaptainAccountDeleteError,
} from "@/lib/captain/profile/account-delete";
import { consumeUserRateLimit } from "@/lib/rate-limit";
import { deleteCaptainAccountSchema } from "@/lib/validations/profile-data-danger";

/** Permanently delete the signed-in captain account and owned households. */
export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const parsed = deleteCaptainAccountSchema.safeParse(body);
  if (!parsed.success) {
    return jsonApiError(
      {
        error: "Confirm your email and type DELETE to permanently delete.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "account_delete");
    try {
      await assertCaptainTwoFactorProof({
        userId,
        code: parsed.data.totpCode,
        recovery: parsed.data.totpRecovery,
      });
    } catch (err) {
      if (err instanceof Error && err.message === "TWO_FACTOR_REQUIRED") {
        return jsonApiError(
          {
            error: "Enter your authenticator code.",
            code: "TWO_FACTOR_REQUIRED",
            requestId,
          },
          401,
        );
      }
      if (err instanceof Error && err.message === "INVALID_TWO_FACTOR") {
        return jsonApiError(
          {
            error: "Invalid authenticator code.",
            code: "INVALID_TWO_FACTOR",
            requestId,
          },
          401,
        );
      }
      throw err;
    }
    const result = await deleteCaptainAccount({
      userId,
      confirmEmail: parsed.data.confirmEmail,
      confirmPhrase: parsed.data.confirmPhrase,
      currentPassword: parsed.data.currentPassword,
    });
    return NextResponse.json({
      ok: true,
      redirectTo: result.redirectTo,
      householdsDeleted: result.householdsDeleted,
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes("Rate limit")) {
      return jsonApiError(
        {
          error: publicApiErrorMessage(err, "Too many attempts."),
          code: "RATE_LIMITED",
          requestId,
        },
        429,
      );
    }
    const mapped = mapCaptainAccountDeleteError(err);
    return jsonApiError(
      {
        error: mapped.message,
        code: mapped.code ?? "INTERNAL_ERROR",
        requestId,
      },
      mapped.status,
    );
  }
}
