import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import {
  issueTurnstilePassCookie,
  TURNSTILE_INFRA_FAILURE_REASONS,
  verifyTurnstileToken,
} from "@/lib/auth/turnstile";
import {
  isTurnstileAction,
  TURNSTILE_ACTIONS,
} from "@/lib/auth/turnstile-shared";
import { logger } from "@/lib/logger";
import { reportWarning } from "@/lib/observability/report-exception";
import { getClientIp } from "@/lib/request-ip";

const TURNSTILE_UNAVAILABLE_COPY =
  "Security check is temporarily unavailable. Please try again in a moment.";

/**
 * Pre-verify Turnstile for flows that cannot pass a token into the handler
 * (NextAuth Email magic-link). Issues a short-lived pass cookie on success.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  let body: { token?: unknown; action?: unknown };
  try {
    body = (await request.json()) as { token?: unknown; action?: unknown };
  } catch {
    return jsonError("Invalid request", 400, { requestId });
  }

  const action = isTurnstileAction(body.action)
    ? body.action
    : TURNSTILE_ACTIONS.magicLink;

  // Only magic-link uses the pass cookie today.
  if (action !== TURNSTILE_ACTIONS.magicLink) {
    return jsonError("Invalid action", 400, { requestId });
  }

  const ip = getClientIp(request.headers);
  const unavailable = (reason: string, err?: unknown) => {
    const message =
      err === undefined
        ? reason
        : err instanceof Error
          ? err.message
          : String(err);
    logger.warn("auth.turnstile.unavailable", { reason, error: message });
    reportWarning("auth.turnstile_unavailable", {
      requestId,
      route: "/api/auth/turnstile",
      extras: { reason, error: message },
    });
    return jsonError(TURNSTILE_UNAVAILABLE_COPY, 503, {
      requestId,
      code: "TURNSTILE_UNAVAILABLE",
    });
  };

  try {
    // Cold Ops settings load can throw; surface 503 + copy, not a raw 500.
    const result = await verifyTurnstileToken({
      token: body.token,
      action,
      remoteip: ip,
    });
    if (!result.ok) {
      // Siteverify outage is infra, not a rejected challenge. Still fail-closed.
      if (TURNSTILE_INFRA_FAILURE_REASONS.has(result.reason)) {
        return unavailable(result.reason);
      }
      return jsonError("Verification failed", 403, {
        requestId,
        code: result.reason,
      });
    }
    // Cookie issuance re-reads enforcement settings; keep it inside the boundary.
    await issueTurnstilePassCookie(action);
  } catch (err) {
    return unavailable("settings_unavailable", err);
  }
  return jsonOk({ ok: true }, requestId);
}
