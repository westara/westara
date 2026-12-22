/** Correlation id for API logs and client error surfaces. */

export const REQUEST_ID_HEADER = "x-request-id";

const REQUEST_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

/** Create a short opaque id (edge + Node safe). */
export function createRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Prefer inbound header when valid; otherwise mint a new id. */
export function resolveRequestId(request?: Request | null): string {
  if (!request) return createRequestId();
  const raw = request.headers.get(REQUEST_ID_HEADER)?.trim();
  if (raw && REQUEST_ID_RE.test(raw)) return raw;
  return createRequestId();
}
