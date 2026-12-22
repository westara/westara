import { IBKR_CONNECT_PARTIAL_CODE } from "@/lib/captain/ibkr-connect/ibkr-connect-shared";

export type IbkrConnectMappedError = {
  status: number;
  error: string;
  code: string;
};

export type IbkrConnectUiKey =
  | "errorTokenExpired"
  | "errorTokenInvalid"
  | "errorQuery"
  | "errorPaper"
  | "errorNotDepot"
  | "errorAlreadyLinked"
  | "errorMaxConnections"
  | "errorDisabled"
  | "errorEncryption"
  | "errorForbidden"
  | "errorRateLimited"
  | "errorVendor"
  | "errorBusy"
  | "lastErrorGeneric"
  | "lastErrorPartial"
  | "lastErrorDisabled"
  | "lastErrorBusy"
  | "toastConnectFailed";

type ClassRow = {
  httpStatus: number;
  uiKey: IbkrConnectUiKey;
  httpError: string;
};

const BY_CODE: Record<string, ClassRow> = {
  TOKEN_EXPIRED: {
    httpStatus: 400,
    uiKey: "errorTokenExpired",
    httpError: "That Flex token has expired. Generate a new token in IBKR.",
  },
  TOKEN_INVALID: {
    httpStatus: 400,
    uiKey: "errorTokenInvalid",
    httpError: "Could not validate that Flex token with Interactive Brokers.",
  },
  QUERY_NOT_FOUND: {
    httpStatus: 400,
    uiKey: "errorQuery",
    httpError:
      "That Flex query did not return trades or cash. Use an Activity Flex Query.",
  },
  PAPER_ACCOUNT_REJECTED: {
    httpStatus: 400,
    uiKey: "errorPaper",
    httpError: "Paper accounts are not supported. Use a live U-account.",
  },
  ACCOUNT_NOT_DEPOT: {
    httpStatus: 400,
    uiKey: "errorNotDepot",
    httpError: "Connect IBKR on a Depot account.",
  },
  ACCOUNT_NOT_FOUND: {
    httpStatus: 404,
    uiKey: "errorNotDepot",
    httpError: "That account was not found.",
  },
  ALREADY_LINKED_ACCOUNT: {
    httpStatus: 409,
    uiKey: "errorAlreadyLinked",
    httpError: "That IBKR account is already connected to another depot.",
  },
  STATEMENT_NOT_READY: {
    httpStatus: 503,
    uiKey: "errorVendor",
    httpError: "IBKR is still generating the report. Try again in a moment.",
  },
  ENCRYPTION_REQUIRED: {
    httpStatus: 503,
    uiKey: "errorEncryption",
    httpError: "Integration encryption is not configured.",
  },
  CONNECT_DISABLED: {
    httpStatus: 403,
    uiKey: "errorDisabled",
    httpError: "IBKR connect is off.",
  },
  RATE_LIMITED: {
    httpStatus: 429,
    uiKey: "errorRateLimited",
    httpError: "Too many IBKR requests. Wait a minute and try again.",
  },
  SYNC_IN_PROGRESS: {
    httpStatus: 409,
    uiKey: "errorBusy",
    httpError: "A sync is already running for this connection.",
  },
  FLEX_HOST_REJECTED: {
    httpStatus: 502,
    uiKey: "errorVendor",
    httpError: "IBKR returned an unexpected report host.",
  },
  CONNECTION_NOT_FOUND: {
    httpStatus: 404,
    uiKey: "errorNotDepot",
    httpError: "No IBKR connection on that depot.",
  },
  MAX_CONNECTIONS: {
    httpStatus: 400,
    uiKey: "errorMaxConnections",
    httpError: "This household already has the maximum IBKR connections.",
  },
  [IBKR_CONNECT_PARTIAL_CODE]: {
    httpStatus: 200,
    uiKey: "lastErrorPartial",
    httpError: "Large history — sync continuing on next run",
  },
};

export function mapIbkrConnectError(raw: string): IbkrConnectMappedError {
  const code = raw.trim().split(/\s+/)[0] ?? "TOKEN_INVALID";
  const row = BY_CODE[code] ?? {
    httpStatus: 502,
    uiKey: "errorVendor" as const,
    httpError: "Could not complete the IBKR request.",
  };
  return { status: row.httpStatus, error: row.httpError, code };
}

export function classifyIbkrConnectError(raw: string): {
  uiKey: IbkrConnectUiKey;
  code: string;
} {
  const mapped = mapIbkrConnectError(raw);
  const row = BY_CODE[mapped.code];
  return { uiKey: row?.uiKey ?? "errorVendor", code: mapped.code };
}
