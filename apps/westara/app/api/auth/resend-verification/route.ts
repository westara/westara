import { eq } from "drizzle-orm";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import {
  createEmailVerificationToken,
  sendEmailVerification,
} from "@/lib/auth/email-verification";
import {
  buildVerifyEmailPath,
  isSafeDevVerifyPath,
  shouldExposeDevVerifyPath,
} from "@/lib/auth/email-verification-shared";
import { sendExistingAccountSignupNotice } from "@/lib/auth/existing-account-signup-email";
import {
  AuthRateLimitError,
  assertWithinAuthRateLimit,
  recordAuthAttempt,
  retryAfterMinutes,
} from "@/lib/auth/throttle";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { isSaaS } from "@/lib/deployment/mode";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";
import { resendVerificationSchema } from "@/lib/validations/onboarding";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);

  if (!isSaaS()) {
    return jsonError("Not available", 404, { requestId });
  }

  let body: { email: string };
  try {
    body = resendVerificationSchema.parse(await request.json());
  } catch {
    return jsonError("Invalid request", 400, { requestId });
  }

  const email = body.email.trim().toLowerCase();
  const ip = getClientIp(request.headers) ?? "unknown";

  try {
    await assertWithinAuthRateLimit("verify_email", `${email}|${ip}`);
    await assertWithinAuthRateLimit("verification_email_send", email);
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

  await recordAuthAttempt("verify_email", `${email}|${ip}`);
  await recordAuthAttempt("verification_email_send", email);

  const [user] = await withServiceDb((db) =>
    db
      .select({ emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.email, email))
      .limit(1),
  );

  // Anti-enumeration — same response whether or not the account exists.
  // (devVerifyPath is only attached when we actually minted a token for an
  // unverified account, so it does not leak existence in production — and
  // shouldExposeDevVerifyPath is false outside development.)
  let devVerifyPath: string | undefined;
  if (user && !user.emailVerified) {
    const token = await createEmailVerificationToken(email);
    if (shouldExposeDevVerifyPath()) {
      const candidate = buildVerifyEmailPath(email, { token });
      if (isSafeDevVerifyPath(candidate)) devVerifyPath = candidate;
    }
    try {
      await sendEmailVerification(email, token);
    } catch (err) {
      logger.error("auth.resend_verification.send_failed", {
        email,
        requestId,
        error: err instanceof Error ? err.message : String(err),
      });
      return jsonError(
        "Could not send the verification email right now. Please try again in a few minutes.",
        500,
        { requestId },
      );
    }
  } else if (user?.emailVerified) {
    // Same success JSON as unknown/unverified — fire-and-forget so a send
    // failure does not leak that a verified account exists (500 vs 200).
    void sendExistingAccountSignupNotice(email).catch((err) => {
      logger.error("auth.resend_verification.existing_notice_failed", {
        email,
        requestId,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  return jsonOk(
    {
      ok: true,
      message: "If an account exists, a new email has been sent.",
      ...(devVerifyPath ? { devVerifyPath } : {}),
    },
    requestId,
  );
}
