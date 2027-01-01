import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import {
  getPasskeyOffer,
  PASSKEY_OFFER_NOTICE_ID,
} from "@/lib/auth/passkey-settings";
import { getApiUserId } from "@/lib/auth/session";
import { dismissWhatsNewRelease } from "@/lib/captain/whats-new/whats-new-service";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    return jsonOk(await getPasskeyOffer(userId), requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "settings.passkeys.offer",
      userId,
      requestId,
    });
  }
}

/** "No thanks" is final, on every device. */
export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await dismissWhatsNewRelease({
      userId,
      releaseId: PASSKEY_OFFER_NOTICE_ID,
    });
    return jsonOk({ ok: true }, requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "settings.passkeys.offer.dismiss",
      userId,
      requestId,
    });
  }
}
