import { cookies } from "next/headers";
import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { safeAuthCallbackPath } from "@/lib/auth/auth-callback-shared";
import { parseAuthDomainBody } from "@/lib/auth/auth-request-body-shared";
import {
  EMAIL_CODE_BROWSER_COOKIE,
  expiredEmailCodeBrowserCookie,
  redeemEmailCode,
} from "@/lib/auth/email-code";
import { isEmailCode } from "@/lib/auth/email-code-shared";
import { normalizeAuthEmailParam } from "@/lib/auth/email-verification-shared";
import { buildMagicLinkCallbackUrl } from "@/lib/auth/magic-link";
import { sovereignBlocksAuthProvider } from "@/lib/auth/sovereign-account-gate";
import { AuthRateLimitError, consumeAuthRateLimit } from "@/lib/auth/throttle";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";

const bodySchema = z
  .object({
    email: z.string().max(320),
    code: z.string().max(12),
    callbackUrl: z.string().max(2_048).optional(),
    signup: z.string().max(1_500).optional(),
  })
  .strict();

/**
 * The code from the sign-in letter. One answer for a wrong, old, used or
 * foreign code and for an address without an account, so it reveals nothing.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const invalid = () =>
    jsonError("Code invalid or expired", 400, {
      requestId,
      code: "INVALID_CODE",
    });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError("Invalid request", 400, { requestId });
  }
  const parsed = parseAuthDomainBody(bodySchema, raw);
  if (!parsed.ok) return jsonError("Invalid request", 400, { requestId });

  const email = normalizeAuthEmailParam(parsed.data.email);
  const { code } = parsed.data;
  if (!email || !isEmailCode(code)) return invalid();
  // Self-hosted installs know passwords only and never send such a letter.
  if (sovereignBlocksAuthProvider("email")) return invalid();

  try {
    // Every try counts, right or wrong, known address or not.
    const ip = getClientIp(request.headers) ?? "unknown";
    await consumeAuthRateLimit("email_code_ip", ip);
    await consumeAuthRateLimit("email_code", email);
    await consumeAuthRateLimit("email_code_day", email);
  } catch (error) {
    if (!(error instanceof AuthRateLimitError)) throw error;
    logger.warn("auth.email_code.throttled", { email });
    return jsonError("Too many attempts", 429, {
      requestId,
      code: "RATE_LIMITED",
    });
  }

  const browserKey = (await cookies()).get(EMAIL_CODE_BROWSER_COOKIE)?.value;
  const token = await redeemEmailCode({ email, code, browserKey });
  if (!token) return invalid();

  // Same last step as the emailed link. A path, so the host cannot change.
  const next = new URL(
    buildMagicLinkCallbackUrl(new URL(request.url).origin, {
      token,
      email,
      callbackUrl: safeAuthCallbackPath(parsed.data.callbackUrl),
      signup: parsed.data.signup,
    }),
  );
  const res = jsonOk({ url: `${next.pathname}${next.search}` }, requestId);
  res.headers.append("set-cookie", expiredEmailCodeBrowserCookie());
  res.headers.set("cache-control", "no-store");
  return res;
}
