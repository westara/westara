import { cookies } from "next/headers";

import { PASSKEY_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { DomainError } from "@/lib/api/domain-error-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import {
  PASSKEY_BROWSER_COOKIE,
  passkeyBrowserCookie,
  passkeyBrowserKey,
} from "@/lib/auth/passkey-challenge";
import {
  consumePasskeyChange,
  requirePasskeyHost,
} from "@/lib/auth/passkey-settings";
import { assertPasskeyStepUp } from "@/lib/auth/passkey-step-up";
import { startPasskeyRegistration } from "@/lib/auth/passkeys";
import { getApiUserId, getSession } from "@/lib/auth/session";
import { passkeyProofSchema } from "@/lib/validations/passkeys";

/** First step of adding: proof of the person, then a challenge. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await consumePasskeyChange(userId);
    const rp = await requirePasskeyHost(userId);
    const proof = passkeyProofSchema.safeParse(
      await request.json().catch(() => ({})),
    );
    if (!proof.success) throw new DomainError("PASSKEY_INVALID");
    await assertPasskeyStepUp({
      userId,
      session: await getSession(),
      ...proof.data,
    });
    const browserKey = passkeyBrowserKey(
      (await cookies()).get(PASSKEY_BROWSER_COOKIE)?.value,
    );
    const options = await startPasskeyRegistration({ userId, browserKey, rp });
    const res = jsonOk({ options }, requestId);
    res.headers.append("set-cookie", passkeyBrowserCookie(browserKey));
    res.headers.set("cache-control", "no-store");
    return res;
  } catch (error) {
    return mapApiError(error, {
      route: "settings.passkeys.options",
      userId,
      requestId,
      domainMessages: PASSKEY_DOMAIN_ERROR_MAP,
    });
  }
}
