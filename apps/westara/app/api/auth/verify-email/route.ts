import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { verifyEmailToken } from "@/lib/auth/email-verification";
import {
  AuthRateLimitError,
  assertWithinAuthRateLimit,
  recordAuthAttempt,
  retryAfterMinutes,
} from "@/lib/auth/throttle";
import { getClientIp } from "@/lib/request-ip";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const ip = getClientIp(request.headers) ?? "unknown";

  try {
    await assertWithinAuthRateLimit("verify_email", ip);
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

  let email: string | undefined;
  let token: string | undefined;
  try {
    const body = (await request.json()) as { email?: string; token?: string };
    email = body.email?.trim();
    token = body.token?.trim();
  } catch {
    return jsonError("Invalid verification link", 400, { requestId });
  }

  if (!email || !token) {
    return jsonError("Invalid verification link", 400, { requestId });
  }

  await recordAuthAttempt("verify_email", ip);

  const ok = await verifyEmailToken(email, token);
  if (!ok) {
    return jsonError(
      "Link expired or invalid. Request a new verification email.",
      400,
      { requestId },
    );
  }

  return jsonOk({ ok: true, verified: true }, requestId);
}
