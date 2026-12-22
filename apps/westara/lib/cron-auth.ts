/** Shared Vercel cron bearer validation. */

export const CRON_PATHS = new Set([
  "/api/prices/refresh",
  "/api/alerts/check",
  "/api/momentum/compute",
  "/api/momentum/backfill",
  "/api/fleet/reconcile",
  "/api/bank-ais/cron-sync",
  "/api/bank-ais/cron-disconnect",
  "/api/watchlist/pulse-cron",
  "/api/billing/btcpay/renewal-cron",
  "/api/billing/btcpay/lifecycle-cron",
  "/api/billing/signup-trial/expire-cron",
  "/api/referral/settle-cron",
  "/api/btc-watch/sync-cron",
  "/api/etoro-connect/sync-cron",
  "/api/wealthapi-connect/sync-cron",
  "/api/ibkr-connect/sync-cron",
  "/api/auth/sessions-cleanup-cron",
  "/api/feedback/purge-cron",
  "/api/ops/support/waiting-close-cron",
  "/api/ops/support/purge-cron",
  "/api/mcp/retention-cron",
  "/api/comms/notes-consent-purge-cron",
  "/api/auth/signup-attribution-purge-cron",
  "/api/analytics/posthog-deletion-retry-cron",
  "/api/demo/showcase-replay-cron",
]);

/**
 * Constant-time string comparison. Avoids `crypto.timingSafeEqual` so this stays
 * usable in the edge runtime (middleware), and always walks the full length of
 * both inputs so the comparison time does not leak how many leading characters
 * matched.
 */
function timingSafeEqual(a: string, b: string): boolean {
  let mismatch = a.length ^ b.length;
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export function isCronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const header = request.headers.get("authorization");
  if (!header) return false;

  return timingSafeEqual(header, `Bearer ${secret}`);
}
