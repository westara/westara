import { cookies } from "next/headers";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import {
  PASSKEY_BROWSER_COOKIE,
  passkeyBrowserCookie,
  passkeyBrowserKey,
} from "@/lib/auth/passkey-challenge";
import { startPasskeySignIn } from "@/lib/auth/passkey-sign-in";
import { activePasskeyHost } from "@/lib/auth/passkey-switch";
import { AuthRateLimitError, consumeAuthRateLimit } from "@/lib/auth/throttle";
import { getClientIp } from "@/lib/request-ip";

/** A fresh challenge. The same answer for everyone: no address is asked. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const rp = await activePasskeyHost();
  if (!rp) {
    return jsonError("Passkeys are not available here", 404, {
      requestId,
      code: "PASSKEY_UNAVAILABLE",
    });
  }
  try {
    const ip = getClientIp(request.headers) ?? "unknown";
    await consumeAuthRateLimit("passkey_options_ip", ip);
  } catch (error) {
    if (!(error instanceof AuthRateLimitError)) throw error;
    return jsonError("Too many attempts", 429, {
      requestId,
      code: "RATE_LIMITED",
    });
  }

  const browserKey = passkeyBrowserKey(
    (await cookies()).get(PASSKEY_BROWSER_COOKIE)?.value,
  );
  const options = await startPasskeySignIn({ browserKey, rp });
  const res = jsonOk({ options }, requestId);
  res.headers.append("set-cookie", passkeyBrowserCookie(browserKey));
  res.headers.set("cache-control", "no-store");
  return res;
}
