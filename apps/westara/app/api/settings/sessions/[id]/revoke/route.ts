import type { NextRequest } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import { readCurrentSessionToken } from "@/lib/auth/captain-session-cookie";
import { isSessionSid } from "@/lib/auth/captain-session-shared";
import { revokeOwnCaptainSession } from "@/lib/auth/captain-sessions";
import { getApiUserId } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  const token = await readCurrentSessionToken(request);
  const currentSid =
    token?.sub === userId &&
    typeof token.sid === "string" &&
    isSessionSid(token.sid)
      ? token.sid
      : null;

  const result = await revokeOwnCaptainSession(userId, id, currentSid);
  if (result === "current") {
    return jsonError("This device stays signed in.", 400, {
      requestId,
      code: "CURRENT_SESSION",
    });
  }
  if (result === "not_found") {
    return jsonError("Session not found.", 404, {
      requestId,
      code: "NOT_FOUND",
    });
  }
  return jsonOk({ ok: true }, requestId);
}
