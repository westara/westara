import type { NextRequest } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, unauthorizedJson } from "@/lib/auth/api-response";
import { readCurrentSessionToken } from "@/lib/auth/captain-session-cookie";
import { isSessionSid } from "@/lib/auth/captain-session-shared";
import { listOwnCaptainSessions } from "@/lib/auth/captain-sessions";
import { getApiUserId, getSession } from "@/lib/auth/session";

export const runtime = "nodejs";

/** The signed-in captain's own sessions. No userId query param. */
export async function GET(request: NextRequest) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const [session, token] = await Promise.all([
      getSession(),
      readCurrentSessionToken(request),
    ]);
    const sidFromToken =
      token?.sub === userId && typeof token.sid === "string" ? token.sid : null;
    const sid =
      sidFromToken && isSessionSid(sidFromToken)
        ? sidFromToken
        : session?.sid && isSessionSid(session.sid)
          ? session.sid
          : null;
    const sessions = await listOwnCaptainSessions(userId, sid);
    return Response.json({ sessions, requestId });
  } catch {
    return jsonError("Could not load sessions", 500, {
      requestId,
      code: "SESSIONS_UNAVAILABLE",
    });
  }
}
