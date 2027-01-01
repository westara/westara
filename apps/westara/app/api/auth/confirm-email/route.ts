import type { NextRequest } from "next/server";
import type { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import {
  readCurrentSessionToken,
  writeReissuedSessionCookie,
} from "@/lib/auth/captain-session-cookie";
import { isSessionSid } from "@/lib/auth/captain-session-shared";
import {
  confirmEmailChange,
  readEmailChangeLink,
} from "@/lib/auth/email-change";
import { getApiUserId } from "@/lib/auth/session";
import {
  AuthRateLimitError,
  consumeAuthRateLimit,
  retryAfterMinutes,
} from "@/lib/auth/throttle";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";
import { confirmEmailChangeSchema } from "@/lib/validations/onboarding";

export const runtime = "nodejs";

/** The link to a new sign-in email. See `lib/auth/email-change.ts`. */
export async function POST(request: NextRequest) {
  const requestId = resolveRequestId(request);
  const ip = getClientIp(request.headers) ?? "unknown";
  const invalid = () =>
    jsonError("This link has expired or was already used.", 400, {
      requestId,
      code: "LINK_INVALID",
    });

  let body: z.infer<typeof confirmEmailChangeSchema>;
  try {
    body = confirmEmailChangeSchema.parse(await request.json());
  } catch {
    return invalid();
  }

  try {
    await consumeAuthRateLimit("verify_email", ip);
    const link = await readEmailChangeLink(body.token);
    if (!link) return invalid();
    if (link.state === "done") return jsonOk({ ok: true }, requestId);
    // The same budget as a password sign-in, so the link is no second way to
    // try passwords. Counted before the try: many at once must not pass.
    if (body.password) {
      await consumeAuthRateLimit("login_account", link.currentEmail);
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

  const userId = await getApiUserId();
  const jwt = userId ? await readCurrentSessionToken(request) : null;
  const sid = typeof jwt?.sid === "string" && isSessionSid(jwt.sid);
  const outcome = await confirmEmailChange({
    token: body.token,
    password: body.password,
    session:
      userId && jwt?.sub === userId
        ? { userId, sid: sid ? (jwt.sid as string) : null }
        : null,
  });

  switch (outcome.kind) {
    case "confirmed": {
      if (jwt && jwt.sub === outcome.userId) {
        try {
          await writeReissuedSessionCookie({
            token: { ...jwt, email: outcome.email },
            tokenVersion: outcome.tokenVersion,
            sid: sid ? (jwt.sid as string) : null,
          });
        } catch (error) {
          // The change is done. This browser signs in again.
          logger.error("auth.session_reissue_failed", {
            userId: outcome.userId,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
      return jsonOk({ ok: true }, requestId);
    }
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
    case "taken":
      return jsonError("That email is already registered.", 409, {
        requestId,
        code: "EMAIL_EXISTS",
      });
    case "invalid":
      return invalid();
  }
}
