/** Client-safe AI transport error normalization — no server imports. */

import {
  type AiEntitlementErrorPayload,
  classifyEntitlementErrorPayload,
  classifyXaiErrorMessage,
  type XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";

/** Parse JSON error bodies from failed chat transport responses. */
export function parseAiClientErrorPayload(
  message: string,
): AiEntitlementErrorPayload | null {
  const trimmed = message.trim();
  if (!trimmed.startsWith("{")) return null;

  try {
    const parsed = JSON.parse(trimmed) as AiEntitlementErrorPayload;
    if (
      typeof parsed.error === "string" ||
      typeof parsed.message === "string" ||
      parsed.code
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

/** Unwrap JSON error bodies from failed chat transport responses. */
export function normalizeAiClientErrorMessage(message: string): string {
  const payload = parseAiClientErrorPayload(message);
  if (!payload) return message.trim();

  const inner = payload.error ?? payload.message;
  return typeof inner === "string" && inner.trim()
    ? inner.trim()
    : message.trim();
}

/** Classify transport failures using structured entitlement fields when present. */
export function classifyAiClientError(message: string): XaiErrorKind {
  const payload = parseAiClientErrorPayload(message);
  if (payload?.code) {
    const kind = classifyEntitlementErrorPayload(payload);
    if (kind) return kind;
  }
  return classifyXaiErrorMessage(normalizeAiClientErrorMessage(message));
}

/** True when assistant text is a failed API payload, not a real Grok reply. */
export function isAiTransportErrorText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return false;
  return classifyAiClientError(trimmed) !== "unknown";
}
