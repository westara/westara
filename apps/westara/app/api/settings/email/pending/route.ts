import { EMAIL_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import { cancelEmailChange, resendEmailChange } from "@/lib/auth/email-change";
import { getApiUserId } from "@/lib/auth/session";

/** Send the link again. The change itself was approved when it was asked for. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    return jsonOk(
      { ok: true, ...(await resendEmailChange(userId)) },
      requestId,
    );
  } catch (error) {
    return mapApiError(error, {
      route: "settings.email.pending.resend",
      userId,
      requestId,
      domainMessages: EMAIL_DOMAIN_ERROR_MAP,
    });
  }
}

/** Stop the open change. A signed-in session is enough: it only keeps things. */
export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await cancelEmailChange(userId);
    return jsonOk({ ok: true }, requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "settings.email.pending.cancel",
      userId,
      requestId,
      domainMessages: EMAIL_DOMAIN_ERROR_MAP,
    });
  }
}
