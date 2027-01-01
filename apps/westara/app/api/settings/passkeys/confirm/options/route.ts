import { cookies } from "next/headers";

import { PASSKEY_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import {
  PASSKEY_BROWSER_COOKIE,
  passkeyBrowserCookie,
  passkeyBrowserKey,
} from "@/lib/auth/passkey-challenge";
import { startPasskeyConfirm } from "@/lib/auth/passkey-confirm";
import {
  consumePasskeyConfirmTry,
  requirePasskeyConfirmer,
  requirePasskeyHost,
} from "@/lib/auth/passkey-settings";
import { getApiUserId, getSession } from "@/lib/auth/session";

/** First step of "Confirm with passkey": a challenge for the own passkeys. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await consumePasskeyConfirmTry(userId);
    const rp = await requirePasskeyHost(userId);
    const who = requirePasskeyConfirmer(userId, await getSession());
    const browserKey = passkeyBrowserKey(
      (await cookies()).get(PASSKEY_BROWSER_COOKIE)?.value,
    );
    const options = await startPasskeyConfirm({ who, browserKey, rp });
    const res = jsonOk({ options }, requestId);
    res.headers.append("set-cookie", passkeyBrowserCookie(browserKey));
    res.headers.set("cache-control", "no-store");
    return res;
  } catch (error) {
    return mapApiError(error, {
      route: "settings.passkeys.confirm.options",
      userId,
      requestId,
      domainMessages: PASSKEY_DOMAIN_ERROR_MAP,
    });
  }
}
