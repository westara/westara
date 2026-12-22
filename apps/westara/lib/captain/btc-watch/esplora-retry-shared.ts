/**
 * Pure Esplora HTTP retry policy — public hosts (mempool.space) rate-limit hard.
 */

/** HTTP statuses worth retrying before failing the address/sync. */
export function isEsploraTransientStatus(status: number): boolean {
  return status === 429 || status === 503;
}

/**
 * Backoff delay for attempt index `attempt` (0-based), honoring Retry-After seconds when present.
 * Capped so Vercel serverless budgets stay sane.
 */
export function esploraRetryDelayMs(
  attempt: number,
  retryAfterHeader: string | null | undefined,
): number {
  const raw = retryAfterHeader?.trim() ?? "";
  if (raw) {
    const asNumber = Number(raw);
    if (Number.isFinite(asNumber) && asNumber >= 0) {
      return Math.min(Math.ceil(asNumber * 1000), 30_000);
    }
    const asDate = Date.parse(raw);
    if (Number.isFinite(asDate)) {
      const wait = asDate - Date.now();
      if (wait > 0) return Math.min(wait, 30_000);
    }
  }
  const base = 900 * 2 ** Math.max(0, attempt);
  return Math.min(base, 8_000);
}

/** Default attempts = 1 initial + this many retries. */
export const ESPLORA_TRANSIENT_MAX_RETRIES = 3;

/**
 * A platform list can leave a hung host. One abort is enough to hop.
 * A lone host still gets the full transport retry. HTTP 429 and 503
 * keep the status retry either way.
 */
export function esploraTransportRetryLimit(canFailover: boolean): number {
  return canFailover ? 0 : ESPLORA_TRANSIENT_MAX_RETRIES;
}
