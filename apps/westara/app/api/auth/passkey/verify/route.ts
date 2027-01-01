import { cookies } from "next/headers";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { parseAuthDomainBody } from "@/lib/auth/auth-request-body-shared";
import { PASSKEY_BROWSER_COOKIE } from "@/lib/auth/passkey-challenge";
import { verifyPasskeySignIn } from "@/lib/auth/passkey-sign-in";
import { activePasskeyHost } from "@/lib/auth/passkey-switch";
import { AuthRateLimitError, consumeAuthRateLimit } from "@/lib/auth/throttle";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";
import { passkeySignInSchema } from "@/lib/validations/passkeys";

/**
 * The device's answer. One refusal for an unknown, removed or foreign passkey,
 * an old challenge and a closed account, so it reveals nothing.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const invalid = () =>
    jsonError("Passkey sign-in failed", 400, {
      requestId,
      code: "INVALID_PASSKEY",
    });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError("Invalid request", 400, { requestId });
  }
  const parsed = parseAuthDomainBody(passkeySignInSchema, raw);
  if (!parsed.ok) return jsonError("Invalid request", 400, { requestId });
  const rp = await activePasskeyHost();
  if (!rp) return invalid();

  try {
    // Every try counts, right or wrong.
    const ip = getClientIp(request.headers) ?? "unknown";
    await consumeAuthRateLimit("passkey_verify_ip", ip);
  } catch (error) {
    if (!(error instanceof AuthRateLimitError)) throw error;
    logger.warn("auth.passkey.throttled", {});
    return jsonError("Too many attempts", 429, {
      requestId,
      code: "RATE_LIMITED",
    });
  }

  const token = await verifyPasskeySignIn({
    response: parsed.data.response,
    browserKey: (await cookies()).get(PASSKEY_BROWSER_COOKIE)?.value,
    rp,
  });
  if (!token) return invalid();
  const res = jsonOk({ token }, requestId);
  res.headers.set("cache-control", "no-store");
  return res;
}
