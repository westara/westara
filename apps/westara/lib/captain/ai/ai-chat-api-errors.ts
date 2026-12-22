import { isDomainErrorCode } from "@/lib/api/domain-error-shared";
import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";
import {
  AI_BYOK_HOUSEHOLD_SCOPE,
  AI_BYOK_HOUSEHOLD_SCOPE_MESSAGE,
} from "@/lib/captain/ai/ai-key-scope-shared";
import { EntitlementError } from "@/lib/entitlements/access";
import { entitlementHttpStatus } from "@/lib/entitlements/enforce";
import { entitlementErrorPayload } from "@/lib/entitlements/error-json";

/** JSON error Response helpers for AI chat Transport. */
export function aiChatJsonError(
  error: string,
  status: number,
  requestId?: string,
): Response {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (requestId) headers.set(REQUEST_ID_HEADER, requestId);
  return new Response(
    JSON.stringify({
      error,
      ...(requestId ? { requestId } : {}),
    }),
    { status, headers },
  );
}

/** Map bootstrap failures (API key / budget / entitlements) to HTTP responses. */
export function mapAiChatBootstrapError(
  err: unknown,
  requestId?: string,
): Response {
  if (err instanceof EntitlementError) {
    const payload = entitlementErrorPayload(err);
    const headers = new Headers({ "Content-Type": "application/json" });
    if (requestId) headers.set(REQUEST_ID_HEADER, requestId);
    return new Response(
      JSON.stringify({
        ...payload,
        ...(requestId ? { requestId } : {}),
      }),
      { status: entitlementHttpStatus(err), headers },
    );
  }
  if (isDomainErrorCode(err, AI_BYOK_HOUSEHOLD_SCOPE)) {
    // Own key + other members' data in scope: no model call (P0).
    const headers = new Headers({ "Content-Type": "application/json" });
    if (requestId) headers.set(REQUEST_ID_HEADER, requestId);
    return new Response(
      JSON.stringify({
        error: AI_BYOK_HOUSEHOLD_SCOPE_MESSAGE,
        code: AI_BYOK_HOUSEHOLD_SCOPE,
        ...(requestId ? { requestId } : {}),
      }),
      { status: 409, headers },
    );
  }
  const message = err instanceof Error ? err.message : "AI unavailable";
  return aiChatJsonError(message, 503, requestId);
}
