import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { NAME_PROMPT_NOTICE_ID } from "@/lib/captain/profile/name-prompt";
import { dismissWhatsNewRelease } from "@/lib/captain/whats-new/whats-new-service";

/** "No thanks" to the name question is final, on every device. */
export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await dismissWhatsNewRelease({ userId, releaseId: NAME_PROMPT_NOTICE_ID });
    return jsonOk({ ok: true }, requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "settings.name_prompt.dismiss",
      userId,
      requestId,
    });
  }
}
