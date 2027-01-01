import { PASSKEY_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { DomainError } from "@/lib/api/domain-error-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import { isAuthUserUuid } from "@/lib/auth/auth-signin-side-effects-shared";
import { schedulePasskeyNotice } from "@/lib/auth/passkey-notice";
import { consumePasskeyChange } from "@/lib/auth/passkey-settings";
import { assertPasskeyStepUp } from "@/lib/auth/passkey-step-up";
import { removePasskey, renamePasskey } from "@/lib/auth/passkeys";
import { getApiUserId, getSession } from "@/lib/auth/session";
import {
  passkeyProofSchema,
  passkeyRenameSchema,
} from "@/lib/validations/passkeys";

type PasskeyRouteContext = { params: Promise<{ id: string }> };

async function passkeyIdFrom(context: PasskeyRouteContext): Promise<string> {
  const { id } = await context.params;
  if (!isAuthUserUuid(id)) throw new DomainError("PASSKEY_NOT_FOUND");
  return id;
}

/** A name is only a label: an open session is enough. */
export async function PATCH(request: Request, context: PasskeyRouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await consumePasskeyChange(userId);
    const passkeyId = await passkeyIdFrom(context);
    const { name } = passkeyRenameSchema.parse(
      await request.json().catch(() => null),
    );
    if (!(await renamePasskey({ userId, passkeyId, name }))) {
      throw new DomainError("PASSKEY_NOT_FOUND");
    }
    return jsonOk({ ok: true }, requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "settings.passkeys.rename",
      userId,
      requestId,
      domainMessages: PASSKEY_DOMAIN_ERROR_MAP,
    });
  }
}

export async function DELETE(request: Request, context: PasskeyRouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await consumePasskeyChange(userId);
    const passkeyId = await passkeyIdFrom(context);
    const proof = passkeyProofSchema.parse(
      await request.json().catch(() => ({})),
    );
    await assertPasskeyStepUp({
      userId,
      session: await getSession(),
      ...proof,
    });
    const name = await removePasskey({ userId, passkeyId });
    if (name == null) throw new DomainError("PASSKEY_NOT_FOUND");
    schedulePasskeyNotice({ userId, kind: "removed", name });
    return jsonOk({ ok: true }, requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "settings.passkeys.remove",
      userId,
      requestId,
      domainMessages: PASSKEY_DOMAIN_ERROR_MAP,
    });
  }
}
