/** Pure HTTP Retry-After parsing (delta-seconds or HTTP-date). */

/** Milliseconds to wait, or null when the header is missing or unparseable. */
export function parseRetryAfterMs(
  header: string | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  const raw = header?.trim() ?? "";
  if (!raw) return null;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    return Math.ceil(Number(raw) * 1000);
  }
  if (!/[a-z]/i.test(raw)) return null;
  const at = Date.parse(raw);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, at - nowMs);
}
