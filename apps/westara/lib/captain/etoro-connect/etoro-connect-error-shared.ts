/**
 * One eToro error table — HTTP, captain copy, and Ops buckets.
 * Machine codes stay internal; captains see mapped copy.
 */

import {
  ETORO_CONNECT_PARTIAL_CODE,
  ETORO_CONNECT_PARTIAL_LEGACY,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";

export type EtoroConnectMappedError = {
  status: number;
  error: string;
  code: string;
};

export type EtoroConnectUiKey =
  | "errorWriteKey"
  | "errorReadScope"
  | "errorDemoKey"
  | "errorInvalidKey"
  | "errorNotDepot"
  | "errorAlreadyLinked"
  | "errorDisabled"
  | "errorEncryption"
  | "errorMigration"
  | "errorForbidden"
  | "errorRateLimited"
  | "errorVendor"
  | "errorKeysRejected"
  | "lastErrorGeneric"
  | "lastErrorPartial"
  | "lastErrorDisabled"
  | "lastErrorBusy"
  | "toastConnectFailed";

export type EtoroConnectErrorClass = {
  code: string;
  httpStatus: number;
  uiKey: EtoroConnectUiKey;
  severity: "soft" | "hard";
  opsBucket: string;
  httpError: string;
};

type ClassRow = Omit<EtoroConnectErrorClass, "code">;

const GENERIC_HTTP = "Could not complete the eToro request.";

const BY_CODE: Record<string, ClassRow> = {
  WRITE_KEY_REJECTED: {
    httpStatus: 400,
    uiKey: "errorWriteKey",
    severity: "hard",
    opsBucket: "keys",
    httpError:
      "This key can trade. Create a Read-only key in eToro and try again.",
  },
  READ_SCOPE_MISSING: {
    httpStatus: 400,
    uiKey: "errorReadScope",
    severity: "hard",
    opsBucket: "keys",
    httpError: "This key cannot read the real portfolio. Use a Read key.",
  },
  DEMO_KEY_REJECTED: {
    httpStatus: 400,
    uiKey: "errorDemoKey",
    severity: "hard",
    opsBucket: "keys",
    httpError: "Demo keys are not supported. Use a real-account Read key.",
  },
  INVALID_KEY: {
    httpStatus: 400,
    uiKey: "errorInvalidKey",
    severity: "hard",
    opsBucket: "keys",
    httpError: "Could not validate those keys with eToro.",
  },
  ETORO_HTTP_401: {
    httpStatus: 400,
    uiKey: "errorKeysRejected",
    severity: "hard",
    opsBucket: "keys",
    httpError: "eToro rejected those keys.",
  },
  ETORO_HTTP_403: {
    httpStatus: 400,
    uiKey: "errorKeysRejected",
    severity: "hard",
    opsBucket: "keys",
    httpError: "eToro rejected those keys.",
  },
  ACCOUNT_NOT_FOUND: {
    httpStatus: 404,
    uiKey: "lastErrorGeneric",
    severity: "hard",
    opsBucket: "other",
    httpError: "Account not found.",
  },
  ACCOUNT_NOT_DEPOT: {
    httpStatus: 400,
    uiKey: "errorNotDepot",
    severity: "hard",
    opsBucket: "other",
    httpError: "eToro connects only to a Depot account.",
  },
  ALREADY_LINKED_CID: {
    httpStatus: 409,
    uiKey: "errorAlreadyLinked",
    severity: "hard",
    opsBucket: "other",
    httpError: "This eToro account is already connected to another depot.",
  },
  CONNECT_DISABLED: {
    httpStatus: 403,
    uiKey: "lastErrorDisabled",
    severity: "hard",
    opsBucket: "disabled",
    httpError: "eToro connect is off on this instance. Use CSV import.",
  },
  ENCRYPTION_REQUIRED: {
    httpStatus: 503,
    uiKey: "errorEncryption",
    severity: "hard",
    opsBucket: "encryption",
    httpError:
      "Server encryption is not configured (INTEGRATION_SECRETS_KEY). Keys are never stored in plaintext.",
  },
  ENCRYPT_FAILED: {
    httpStatus: 503,
    uiKey: "errorEncryption",
    severity: "hard",
    opsBucket: "encryption",
    httpError:
      "Server encryption is not configured (INTEGRATION_SECRETS_KEY). Keys are never stored in plaintext.",
  },
  PLAINTEXT_SECRET_REFUSED: {
    httpStatus: 500,
    uiKey: "errorEncryption",
    severity: "hard",
    opsBucket: "encryption",
    httpError: "Stored eToro keys are not encrypted. Disconnect and reconnect.",
  },
  DECRYPT_FAILED: {
    httpStatus: 500,
    uiKey: "errorEncryption",
    severity: "hard",
    opsBucket: "encryption",
    httpError: "Stored eToro keys are not encrypted. Disconnect and reconnect.",
  },
  RATE_LIMITED: {
    httpStatus: 429,
    uiKey: "errorRateLimited",
    severity: "soft",
    opsBucket: "rate_limit",
    httpError: "eToro rate-limited the request. Try again shortly.",
  },
  ETORO_HTTP_429: {
    httpStatus: 429,
    uiKey: "errorRateLimited",
    severity: "soft",
    opsBucket: "rate_limit",
    httpError: "eToro rate-limited the request. Try again shortly.",
  },
  MAX_CONNECTIONS: {
    httpStatus: 429,
    uiKey: "lastErrorGeneric",
    severity: "hard",
    opsBucket: "other",
    httpError: "eToro connection limit reached for this household.",
  },
  SYNC_IN_PROGRESS: {
    httpStatus: 409,
    uiKey: "lastErrorBusy",
    severity: "soft",
    opsBucket: "sync_busy",
    httpError: "A sync is already running for this connection.",
  },
  CONNECTION_NOT_FOUND: {
    httpStatus: 404,
    uiKey: "lastErrorGeneric",
    severity: "hard",
    opsBucket: "other",
    httpError: "No eToro connection on this account.",
  },
  CONNECT_FAILED: {
    httpStatus: 500,
    uiKey: "toastConnectFailed",
    severity: "hard",
    opsBucket: "other",
    httpError: "Could not connect eToro.",
  },
  VIEWER_READ_ONLY: {
    httpStatus: 403,
    uiKey: "errorForbidden",
    severity: "hard",
    opsBucket: "other",
    httpError:
      "Your household role is read-only. Ask the owner to upgrade your access if you need to edit.",
  },
  MIGRATION_REQUIRED: {
    httpStatus: 503,
    uiKey: "errorMigration",
    severity: "hard",
    opsBucket: "migration",
    httpError:
      "Database is missing the eToro connect migration (0101). Run pnpm db:migrate, then try again.",
  },
  VALIDATION_ERROR: {
    httpStatus: 400,
    uiKey: "lastErrorGeneric",
    severity: "hard",
    opsBucket: "other",
    httpError: GENERIC_HTTP,
  },
  SYNC_FAILED: {
    httpStatus: 500,
    uiKey: "lastErrorGeneric",
    severity: "hard",
    opsBucket: "other",
    httpError: GENERIC_HTTP,
  },
  UNKNOWN: {
    httpStatus: 500,
    uiKey: "lastErrorGeneric",
    severity: "hard",
    opsBucket: "other",
    httpError: GENERIC_HTTP,
  },
  INTERNAL: {
    httpStatus: 500,
    uiKey: "errorVendor",
    severity: "hard",
    opsBucket: "vendor",
    httpError: "Could not reach eToro. Try again.",
  },
  PARTIAL: {
    httpStatus: 500,
    uiKey: "lastErrorPartial",
    severity: "soft",
    opsBucket: "partial_sync",
    httpError: GENERIC_HTTP,
  },
};

const VENDOR_HTTP: ClassRow = {
  httpStatus: 502,
  uiKey: "errorVendor",
  severity: "hard",
  opsBucket: "vendor",
  httpError: "Could not reach eToro. Try again.",
};

const UNKNOWN_ROW: ClassRow = {
  httpStatus: 500,
  uiKey: "lastErrorGeneric",
  severity: "hard",
  opsBucket: "other",
  httpError: GENERIC_HTTP,
};

export function normalizeEtoroConnectErrorCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "UNKNOWN";
  if (/^[A-Z][A-Z0-9_]+$/.test(trimmed)) return trimmed;
  const token = trimmed.match(/\b([A-Z][A-Z0-9_]{2,})\b/);
  return token?.[1] ?? trimmed;
}

export function etoroConnectErrorLooksLikeMigration(raw: string): boolean {
  return /etoro_connect_connections|etoro_connect_cash_accounts|0101_|0103_|column .* does not exist|relation .* does not exist/i.test(
    raw,
  );
}

function withCode(code: string, row: ClassRow): EtoroConnectErrorClass {
  return { code, ...row };
}

/** Classify a thrown or persisted eToro failure. PARTIAL is a sync result, not HTTP. */
export function classifyEtoroConnectError(
  raw: string | null | undefined,
): EtoroConnectErrorClass {
  const msg = raw?.trim() ?? "";
  if (!msg) return withCode("UNKNOWN", UNKNOWN_ROW);

  if (
    msg === ETORO_CONNECT_PARTIAL_CODE ||
    msg === ETORO_CONNECT_PARTIAL_LEGACY
  ) {
    return withCode(ETORO_CONNECT_PARTIAL_CODE, BY_CODE.PARTIAL);
  }

  if (etoroConnectErrorLooksLikeMigration(msg)) {
    return withCode("MIGRATION_REQUIRED", BY_CODE.MIGRATION_REQUIRED);
  }

  const code = normalizeEtoroConnectErrorCode(msg);
  const known = BY_CODE[code];
  if (known) return withCode(code, known);

  if (code.startsWith("ETORO_HTTP_")) {
    return withCode(code, VENDOR_HTTP);
  }

  if (/^[A-Z][A-Z0-9_]{2,}$/.test(code)) {
    return withCode(code, UNKNOWN_ROW);
  }

  return withCode("UNKNOWN", UNKNOWN_ROW);
}

export function mapEtoroConnectError(rawCode: string): EtoroConnectMappedError {
  const classified = classifyEtoroConnectError(rawCode);
  return {
    status: classified.httpStatus,
    code: classified.code,
    error: classified.httpError,
  };
}
