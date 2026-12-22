/**
 * Pure HTTP mapping for `/api/btc-watch/connect` failures.
 * Keep machine codes (legacy `Error(CODE)` throws) and longer Postgres
 * messages in one place so transport + tests stay aligned.
 */

export type BtcWatchConnectMappedError = {
  status: number;
  error: string;
};

/** Prefer SCREAMING_SNAKE machine codes when present in a longer message. */
export function normalizeBtcWatchConnectErrorCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "UNKNOWN";
  if (/^[A-Z][A-Z0-9_]+$/.test(trimmed)) return trimmed;
  const token = trimmed.match(/\b([A-Z][A-Z0-9_]{2,})\b/);
  return token?.[1] ?? trimmed;
}

export function mapBtcWatchConnectError(
  rawCode: string,
): BtcWatchConnectMappedError {
  const msg = rawCode.trim();
  // Postgres / Drizzle shape often: relation/column missing after migrate lag
  if (
    /column .* does not exist|relation .* does not exist|scan_receive_cursor|scan_change_cursor|btc_watch_connections/i.test(
      msg,
    )
  ) {
    return {
      status: 503,
      error:
        "Database is missing watch-only migrations (0083–0085). Run pnpm db:migrate, then try again.",
    };
  }

  const code = normalizeBtcWatchConnectErrorCode(msg);

  switch (code) {
    case "EMPTY":
    case "INVALID_CHECKSUM":
    case "INVALID_LENGTH":
    case "UNKNOWN_PREFIX":
      return { status: 400, error: "Invalid Bitcoin extended public key." };
    case "PRIVATE_KEY":
    case "SEED_OR_WIF":
      return {
        status: 400,
        error: "Never enter a seed phrase or private key. Paste a zpub only.",
      };
    case "UNSUPPORTED_NETWORK":
      return {
        status: 400,
        error: "Only Bitcoin mainnet zpub / ypub / xpub are supported.",
      };
    case "SCRIPT_TYPE_REQUIRED":
      return {
        status: 400,
        error: "xpub requires a script type. Prefer exporting a zpub.",
      };
    case "ACCOUNT_NOT_FOUND":
      return { status: 404, error: "Account not found." };
    case "NOT_BTC_WALLET":
      return {
        status: 400,
        error: "Watch-only connects only to Bitcoin wallet accounts.",
      };
    case "MAX_WATCH_ACCOUNTS":
      return {
        status: 429,
        error: "Watch-only account limit reached for this household.",
      };
    case "CUSTOM_INDEXER_DISABLED":
      return { status: 400, error: "Custom indexers are disabled." };
    case "ENCRYPTION_REQUIRED":
    case "ENCRYPT_FAILED":
      return {
        status: 503,
        error:
          "Server encryption is not configured (INTEGRATION_SECRETS_KEY). Watch-only never stores a plaintext zpub.",
      };
    case "PLAINTEXT_SECRET_REFUSED":
    case "DECRYPT_FAILED":
      return {
        status: 500,
        error:
          "Stored watch-only key is not encrypted. Disconnect and reconnect after setting INTEGRATION_SECRETS_KEY.",
      };
    case "HTTP_NOT_ALLOWED":
    case "SSRF_BLOCKED":
    case "INVALID_URL":
    case "UNSUPPORTED_SCHEME":
    case "INDEXER_URL_INVALID":
    case "INDEXER_URL_MISSING":
      return { status: 400, error: "Custom indexer URL is not allowed." };
    case "ESPLORA_HTTP_429":
      return { status: 502, error: "Bitcoin indexer rate-limited. Try again." };
    case "CONNECT_FAILED":
      return {
        status: 500,
        error: "Could not connect watch-only wallet.",
      };
    default:
      if (code.startsWith("ESPLORA_")) {
        return {
          status: 502,
          error: "Could not reach the Bitcoin indexer.",
        };
      }
      return { status: 500, error: "Could not connect watch-only wallet." };
  }
}
