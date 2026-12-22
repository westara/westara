/** Client-safe time + number formatters for Ops surfaces. */

/**
 * Staff console is English-first — pin locale so SSR/client and multi-region
 * browsers do not mix de-DE / en-US absolute timestamps in the same session.
 */
export const OPS_STAFF_LOCALE = "en-US";

/** Absolute timestamp for tables, sheets, and generated-at lines. */
export function formatOpsWhen(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(OPS_STAFF_LOCALE, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * Compact absolute for internal notes / claim stamps (always en-US).
 */
export function formatOpsWhenCompact(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(OPS_STAFF_LOCALE, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function formatOpsRelative(
  iso: string | null | undefined,
  nowMs: number = Date.now(),
): string {
  if (!iso) return "—";
  const ms = nowMs - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "just now";
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/**
 * Integers / counts for ops chips and tables — always en-US grouping.
 * Never use bare `n.toLocaleString()` in ops UI.
 */
export function formatOpsNumber(
  value: number | null | undefined,
  options?: Intl.NumberFormatOptions,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(OPS_STAFF_LOCALE, options).format(value);
}
