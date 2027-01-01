import type { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { verifyEmailToken } from "@/lib/auth/email-verification";
import {
  AuthRateLimitError,
  consumeAuthRateLimit,
  retryAfterMinutes,
} from "@/lib/auth/throttle";
import { getClientIp } from "@/lib/request-ip";
import { verifyEmailSchema } from "@/lib/validations/onboarding";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const ip = getClientIp(request.headers) ?? "unknown";

  let body: z.infer<typeof verifyEmailSchema>;
  try {
    body = verifyEmailSchema.parse(await request.json());
  } catch {
    return jsonError("Invalid verification link", 400, { requestId });
  }

  try {
    await consumeAuthRateLimit("verify_email", ip);
    // The same budget as a password sign-in, so the link is no second way to
    // try passwords. Counted before the try: many at once must not pass.
    if (body.password) {
      await consumeAuthRateLimit("login_account", body.email);
    }
  } catch (error) {
    if (error instanceof AuthRateLimitError) {
      return jsonError(
        `Too many attempts. Try again in ${retryAfterMinutes(error)} minutes.`,
        429,
        { requestId, code: "RATE_LIMIT" },
      );
    }
    throw error;
  }

  const outcome = await verifyEmailToken(body.email, body.token, {
    password: body.password,
    withoutPassword: body.withoutPassword,
  });

  switch (outcome) {
    case "confirmed":
      return jsonOk({ ok: true, verified: true }, requestId);
    case "password_required":
      return jsonError("Enter the password of this account.", 400, {
        requestId,
        code: "PASSWORD_REQUIRED",
      });
    case "wrong_password":
      return jsonError("That password is not right.", 400, {
        requestId,
        code: "WRONG_PASSWORD",
      });
    case "invalid":
      return jsonError(
        "Link expired or invalid. Request a new verification email.",
        400,
        { requestId },
      );
  }
}
