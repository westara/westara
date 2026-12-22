import type { NextRequest } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import {
  readCurrentSessionToken,
  writeReissuedSessionCookie,
} from "@/lib/auth/captain-session-cookie";
import { isSessionSid } from "@/lib/auth/captain-session-shared";
import { revokeOtherCaptainSessions } from "@/lib/auth/captain-sessions";
import { getApiUserId } from "@/lib/auth/session";
import {
  AuthRateLimitError,
  assertWithinAuthRateLimit,
  recordAuthAttempt,
} from "@/lib/auth/throttle";
import {
  getLiveUserTokenVersion,
  MISSING_USER_TOKEN_VERSION,
} from "@/lib/auth/token-version";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

/**
 * Signs out every other device. A signed-in session is enough, the same as
 * signing out one device: signing out never grants access.
 */
export async function POST(request: NextRequest) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const token = await readCurrentSessionToken(request);
  if (!token || token.sub !== userId) return unauthorizedJson(requestId);
  const sessionToken = token;
  const keepSid =
    typeof token.sid === "string" && isSessionSid(token.sid) ? token.sid : null;

  try {
    await assertWithinAuthRateLimit("session_revoke_others", userId);
  } catch (error) {
    if (error instanceof AuthRateLimitError) {
      return jsonError("Too many attempts.", 429, {
        requestId,
        code: "RATE_LIMITED",
      });
    }
    throw error;
  }
  await recordAuthAttempt("session_revoke_others", userId);

  const liveVersion = await getLiveUserTokenVersion(userId);
  if (liveVersion === MISSING_USER_TOKEN_VERSION) {
    return unauthorizedJson(requestId);
  }
  const nextVersion = liveVersion + 1;

  async function restoreCurrentCookie(): Promise<void> {
    try {
      await writeReissuedSessionCookie({
        token: sessionToken,
        tokenVersion: liveVersion,
        sid: keepSid,
      });
    } catch (error) {
      logger.error("auth.session_reissue_failed", {
        userId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  try {
    await writeReissuedSessionCookie({
      token: sessionToken,
      tokenVersion: nextVersion,
      sid: keepSid,
    });
  } catch (error) {
    logger.error("auth.session_reissue_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
    return jsonError("Could not keep this device signed in.", 500, {
      requestId,
      code: "SESSION_REISSUE_FAILED",
    });
  }

  let bumped: { tokenVersion: number } | null;
  try {
    bumped = await revokeOtherCaptainSessions({ userId, keepSid });
  } catch (error) {
    await restoreCurrentCookie();
    throw error;
  }
  if (!bumped) {
    await restoreCurrentCookie();
    return jsonError("Could not sign out the other devices.", 409, {
      requestId,
      code: "SESSION_NOT_CURRENT",
    });
  }
  if (bumped.tokenVersion !== nextVersion) {
    try {
      await writeReissuedSessionCookie({
        token: sessionToken,
        tokenVersion: bumped.tokenVersion,
        sid: keepSid,
      });
    } catch (error) {
      logger.error("auth.session_reissue_failed", {
        userId,
        message: error instanceof Error ? error.message : String(error),
      });
      return jsonError("Could not keep this device signed in.", 500, {
        requestId,
        code: "SESSION_REISSUE_FAILED",
      });
    }
  }
  logger.info("auth.sessions_revoked_others", { userId });
  return jsonOk({ ok: true }, requestId);
}
