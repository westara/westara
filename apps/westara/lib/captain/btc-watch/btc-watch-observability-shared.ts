/**
 * Pure helpers for Bitcoin watch-only observability (correlation + metrics).
 * No secrets — safe for unit tests.
 */

export type BtcWatchSyncMetrics = {
  runId: string;
  durationMs: number;
  imported: number;
  addressesScanned: number;
  partial: boolean;
  /** Short machine code when failed; omit on success/partial. */
  errorCode?: string;
};

/** Short stable error code for logs/ops (no free-text PII). */
export function btcWatchErrorCode(message: string): string {
  const m = message.trim();
  if (!m) return "UNKNOWN";
  if (m === "STALE_CONNECTION") return "STALE_CONNECTION";
  if (m === "CONNECTION_NOT_FOUND") return "CONNECTION_NOT_FOUND";
  if (m === "SYNC_IN_PROGRESS") return "SYNC_IN_PROGRESS";
  if (m === "BTC_WATCH_DISABLED") return "BTC_WATCH_DISABLED";
  if (m === "INDEXER_UNRELIABLE") return "INDEXER_UNRELIABLE";
  if (m === "INDEXER_URL_MISSING" || m === "INDEXER_URL_INVALID") {
    return "INDEXER_URL";
  }
  if (m === "PLAINTEXT_SECRET_REFUSED" || m === "ENCRYPTION_REQUIRED") {
    return "ENCRYPTION";
  }
  if (m === "DECRYPT_FAILED") return "DECRYPT";
  if (m.length <= 48 && /^[A-Z][A-Z0-9_]+$/.test(m)) return m;
  return "SYNC_FAILED";
}

/** Truncate run id for human logs (full UUID still stored in DB). */
export function shortBtcWatchRunId(runId: string): string {
  return runId.replace(/-/g, "").slice(0, 12);
}
