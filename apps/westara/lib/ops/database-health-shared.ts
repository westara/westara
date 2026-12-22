/**
 * Pure helpers for Database health probes (no server-only).
 */

/** Coerce driver Date | string timestamps to epoch ms. */
export function timestampToMs(
  value: Date | string | null | undefined,
): number | null {
  if (value == null) return null;
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  const t = Date.parse(String(value));
  return Number.isFinite(t) ? t : null;
}
