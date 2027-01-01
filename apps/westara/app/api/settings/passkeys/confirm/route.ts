import { cookies } from "next/headers";

import { PASSKEY_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { DomainError } from "@/lib/api/domain-error-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import {
  PASSKEY_BROWSER_COOKIE,
  passkeyConfirmCookie,
} from "@/lib/auth/passkey-challenge";
import { finishPasskeyConfirm } from "@/lib/auth/passkey-confirm";
import {
  consumePasskeyConfirmTry,
  requirePasskeyConfirmer,
  requirePasskeyHost,
} from "@/lib/auth/passkey-settings";
import { getApiUserId, getSession } from "@/lib/auth/session";
import { passkeySignInSchema } from "@/lib/validations/passkeys";

/**
 * The device's answer. One refusal for an unknown, removed or foreign passkey
 * and for an old or reused challenge, so it reveals nothing. A success sets a
 * cookie that is good for one change and changes nothing about the session.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    // Every try counts, right or wrong.
    await consumePasskeyConfirmTry(userId);
    const rp = await requirePasskeyHost(userId);
    const who = requirePasskeyConfirmer(userId, await getSession());
    const parsed = passkeySignInSchema.safeParse(
      await request.json().catch(() => null),
    );
    const grant = parsed.success
      ? await finishPasskeyConfirm({
          who,
          response: parsed.data.response,
          browserKey: (await cookies()).get(PASSKEY_BROWSER_COOKIE)?.value,
          rp,
        })
      : null;
    if (!grant) throw new DomainError("PASSKEY_NOT_CONFIRMED");
    const res = jsonOk({ ok: true }, requestId);
    res.headers.append("set-cookie", passkeyConfirmCookie(grant));
    res.headers.set("cache-control", "no-store");
    return res;
  } catch (error) {
    return mapApiError(error, {
      route: "settings.passkeys.confirm",
      userId,
      requestId,
      domainMessages: PASSKEY_DOMAIN_ERROR_MAP,
    });
  }
}
