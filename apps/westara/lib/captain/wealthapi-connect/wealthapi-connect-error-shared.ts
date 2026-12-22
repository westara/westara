/**
 * One WealthAPI error table — HTTP, captain copy, Ops buckets.
 */

export type WealthapiConnectMappedError = {
  status: number;
  error: string;
  code: string;
};

const BY_CODE: Record<string, { status: number; error: string }> = {
  CONNECT_DISABLED: { status: 403, error: "WealthAPI connect is off." },
  ENCRYPTION_REQUIRED: {
    status: 503,
    error: "Encryption is not configured.",
  },
  WEALTHAPI_NOT_CONFIGURED: {
    status: 503,
    error: "WealthAPI secrets are missing.",
  },
  ACCOUNT_NOT_FOUND: { status: 404, error: "Account not found." },
  ACCOUNT_NOT_DEPOT: {
    status: 400,
    error: "Connect this broker to a Depot account.",
  },
  CONNECTION_NOT_FOUND: { status: 404, error: "Connection not found." },
  ALREADY_LINKED: {
    status: 409,
    error: "This broker login is already connected to another depot.",
  },
  MAX_CONNECTIONS: {
    status: 400,
    error: "This household already has the maximum broker connections.",
  },
  WEALTHAPI_AIS_REFUSED: {
    status: 400,
    error: "This path is not Open Banking.",
  },
  WEALTHAPI_BANK_SLUG_REQUIRED: {
    status: 400,
    error: "Pick a broker first.",
  },
  WEALTHAPI_HTTP_401: { status: 401, error: "WealthAPI rejected the session." },
  WEALTHAPI_HTTP_403: { status: 403, error: "WealthAPI rejected the session." },
  WEALTHAPI_HTTP_429: { status: 429, error: "WealthAPI is rate-limiting." },
  WEALTHAPI_RATE_LIMITED: {
    status: 429,
    error: "WealthAPI is rate-limiting.",
  },
  RATE_LIMITED: { status: 429, error: "Too many requests. Try again shortly." },
};

export function mapWealthapiConnectError(
  raw: string,
): WealthapiConnectMappedError {
  const code = raw.trim() || "UNKNOWN";
  const mapped = BY_CODE[code];
  if (mapped) return { status: mapped.status, error: mapped.error, code };
  if (code.startsWith("WEALTHAPI_HTTP_")) {
    return { status: 502, error: "Could not reach WealthAPI.", code };
  }
  return { status: 500, error: "Could not complete the request.", code };
}

export function isWealthapiConnectMigrationMiss(message: string): boolean {
  return /wealthapi_connect_connections|wealthapi_connect_cash_accounts|0110_|column .* does not exist|relation .* does not exist/i.test(
    message,
  );
}
