import { cookies } from "next/headers";
import { PASSKEY_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { DomainError } from "@/lib/api/domain-error-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import { PASSKEY_BROWSER_COOKIE } from "@/lib/auth/passkey-challenge";
import { schedulePasskeyNotice } from "@/lib/auth/passkey-notice";
import {
  consumePasskeyChange,
  getPasskeySettings,
  requirePasskeyHost,
} from "@/lib/auth/passkey-settings";
import { passkeyName } from "@/lib/auth/passkey-shared";
import { finishPasskeyRegistration } from "@/lib/auth/passkeys";
import { getApiUserId } from "@/lib/auth/session";
import { passkeyAddSchema } from "@/lib/validations/passkeys";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    return jsonOk({ ...(await getPasskeySettings(userId)) }, requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "settings.passkeys.list",
      userId,
      requestId,
    });
  }
}

/**
 * Stores a new passkey. The recent sign-in and the authenticator code were
 * checked before the challenge was handed out, and the challenge is bound to
 * this person and this browser.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await consumePasskeyChange(userId);
    const rp = await requirePasskeyHost(userId);
    const parsed = passkeyAddSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) throw new DomainError("PASSKEY_INVALID");
    const passkey = await finishPasskeyRegistration({
      userId,
      name: passkeyName(parsed.data.name, request.headers.get("user-agent")),
      response: parsed.data.response,
      browserKey: (await cookies()).get(PASSKEY_BROWSER_COOKIE)?.value,
      rp,
    });
    schedulePasskeyNotice({ userId, kind: "added", name: passkey.name });
    return jsonOk({ passkey }, requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "settings.passkeys.add",
      userId,
      requestId,
      domainMessages: PASSKEY_DOMAIN_ERROR_MAP,
    });
  }
}
