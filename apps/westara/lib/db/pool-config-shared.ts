/**
 * Pure pool sizing / error classification for Neon + local Postgres.
 * Kept free of DB SDKs so Vitest can cover without opening sockets.
 *
 * Runtime drivers are `@neondatabase/serverless` (remote) and `pg` (local),
 * not postgres.js. Neon PgBouncer is transaction mode and rejects SQL-level
 * PREPARE. postgres.js would need `prepare: false` on that pooler. `pg` and
 * the Neon serverless pool use protocol-level prepared statements, which Neon
 * allows, so these options do not set `prepare`.
 */

/** Shared defaults for serverless-friendly pools (user + owner). */
export const CAPTAIN_POOL_OPTIONS = {
  /**
   * Cap concurrent clients per isolate. A warm Vercel instance must not open
   * a large pool against Neon (direct today, PgBouncer after the pooler flip).
   */
  max: 3,
  min: 0,
  /** Drop idle clients so a warm isolate does not pin Neon compute. */
  idleTimeoutMillis: 10_000,
  /** Fail a new client instead of hanging the request. */
  connectionTimeoutMillis: 10_000,
  /**
   * Recycle clients before Neon/admin restarts leave forever-lived sockets
   * (logs previously showed maxUses: Infinity).
   */
  maxUses: 750,
  /** Hard lifetime (seconds) — forces refresh even under continuous light load. */
  maxLifetimeSeconds: 120,
  /** Let the event loop exit when the pool is idle (Vercel/serverless). */
  allowExitOnIdle: true,
} as const;

/**
 * Hostname (+ path) only — never userinfo — for structured logs.
 */
export function connectionHostLabel(connectionString: string): string {
  try {
    const normalized = connectionString.replace(/^postgresql:/i, "postgres:");
    const url = new URL(normalized);
    const path = url.pathname && url.pathname !== "/" ? url.pathname : "";
    return `${url.hostname}${path}`;
  } catch {
    return "unknown-host";
  }
}

/** Walk Error.cause / nested objects for Postgres + driver codes. */
export function walkErrorChain(err: unknown): unknown[] {
  const out: unknown[] = [];
  let current: unknown = err;
  const seen = new Set<unknown>();
  while (current != null && !seen.has(current) && out.length < 8) {
    seen.add(current);
    out.push(current);
    if (typeof current === "object" && current !== null && "cause" in current) {
      current = (current as { cause: unknown }).cause;
      continue;
    }
    break;
  }
  return out;
}

function errorCode(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    return String((err as { code?: unknown }).code ?? "");
  }
  return "";
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err ?? "");
}

/**
 * Idle / admin disconnects that are expected on serverless + Neon and must not
 * become uncaught exceptions (process exit 129).
 * Walks DrizzleQueryError.cause so wrapped failures still match.
 */
export function isIdleConnectionTerminationError(err: unknown): boolean {
  for (const node of walkErrorChain(err)) {
    const code = errorCode(node);
    const message = errorMessage(node);

    if (isDriverSocketEvent(node)) return true;

    if (
      code === "57P01" || // admin_shutdown / terminating connection due to administrator command
      code === "57P02" || // crash_shutdown
      code === "57P03" || // cannot_connect_now
      code === "08006" || // connection_failure
      code === "08003" || // connection_does_not_exist
      code === "08001" || // sqlclient_unable_to_establish_sqlconnection
      code === "08P01" || // Neon protocol / "server conn crashed?" on WebSocket pool
      code === "ECONNRESET" ||
      code === "ETIMEDOUT" ||
      code === "EPIPE" ||
      code === "ENOTFOUND" ||
      code === "ECONNREFUSED"
    ) {
      return true;
    }

    if (
      /terminating connection/i.test(message) ||
      /connection terminated/i.test(message) ||
      /connection closed/i.test(message) ||
      /Connection terminated unexpectedly/i.test(message) ||
      /web\s*socket.*(?:closed|terminated|error)/i.test(message) ||
      /server closed the connection/i.test(message) ||
      /server conn crashed/i.test(message) ||
      /Client has encountered a connection error/i.test(message) ||
      /fetch failed/i.test(message) ||
      /network error/i.test(message) ||
      /timeout exceeded when trying to connect/i.test(message) ||
      /Connection terminated due to connection timeout/i.test(message)
    ) {
      return true;
    }
  }
  return false;
}

const SAFE_CLIENT_CODE = /^[0-9A-Za-z_]{1,16}$/;

/**
 * Fields safe to log from a pool `error` event.
 * Neon’s WebSocket shim often emits a DOM Event or an Error with an empty
 * message; the SQLSTATE, when present, lives on `cause`.
 */
export function poolClientErrorFields(err: unknown): {
  code?: string;
  message: string;
} {
  let code = "";
  let message = "";
  let socket = false;
  for (const node of walkErrorChain(err)) {
    if (isDriverSocketEvent(node)) socket = true;
    const nodeCode = errorCode(node);
    if (!code && SAFE_CLIENT_CODE.test(nodeCode)) code = nodeCode;
    if (!message && node instanceof Error) {
      const text = node.message.trim();
      if (text) message = text.slice(0, 240);
    }
  }
  if (socket) {
    if (!code) code = "ECONNRESET";
    if (!message) message = "driver socket error";
  }
  if (!message) message = "database client error";
  return code ? { code, message } : { message };
}

const RETRIABLE_CONNECTION_CODES = new Set([
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "08000", // connection_exception
  "08001", // sqlclient_unable_to_establish_sqlconnection
  "08003", // connection_does_not_exist
  "08004", // sqlserver_rejected_establishment_of_sqlconnection
  "08006", // connection_failure
  "08P01", // Neon "server conn crashed?" on WebSocket pool
  "ECONNRESET",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "ENOTFOUND",
]);

const RETRIABLE_CONNECTION_MESSAGES = [
  /terminating connection due to administrator command/i,
  /connection terminated/i,
  /timeout exceeded when trying to connect/i,
  /server conn crashed/i,
  /Client has encountered a connection error/i,
  // Neon WebSocket `error` events are DOM Events. With no listener, the
  // bundled EventEmitter throws this instead of the original failure.
  /^Unhandled error\./,
];

/**
 * Neon’s WebSocket shim emits the DOM `error` event, which is not an Error.
 * pg then forwards that value as the query rejection and as `client` `error`.
 */
export function isDriverSocketEvent(err: unknown): boolean {
  if (err == null || typeof err !== "object" || err instanceof Error) {
    return false;
  }
  if (typeof Event !== "undefined" && err instanceof Event) return true;
  const name = (err as { constructor?: { name?: string } }).constructor?.name;
  return name === "Event" || name === "ErrorEvent" || name === "CloseEvent";
}

/** Turn a Neon socket event / `Unhandled error. ()` into a retriable Error. */
export function driverSocketError(err: unknown): Error {
  if (
    err instanceof Error &&
    /^Unhandled error\./.test(err.message) &&
    !isDriverSocketEvent(err.cause)
  ) {
    const detail = /^Unhandled error\.\s*(?:\((.*)\))?$/
      .exec(err.message)?.[1]
      ?.trim();
    const error = new Error(detail || "Connection terminated unexpectedly");
    (error as { code?: string }).code = errorCode(err) || "ECONNRESET";
    error.cause = err;
    return error;
  }
  const fromEvent =
    err &&
    typeof err === "object" &&
    typeof (err as { message?: unknown }).message === "string"
      ? (err as { message: string }).message.trim()
      : "";
  const error = new Error(fromEvent || "Connection terminated unexpectedly");
  (error as { code?: string }).code = "ECONNRESET";
  error.cause = err instanceof Error ? err : undefined;
  return error;
}

/**
 * Failures worth invalidating the module pool + one retry: the connection died
 * or could not be established, so Postgres rolled back any open transaction.
 * Drizzle "Failed query" wrappers only qualify through their cause chain —
 * an uncoded failure may have committed and must not be replayed.
 */
export function isRetriableDbConnectionError(err: unknown): boolean {
  for (const node of walkErrorChain(err)) {
    if (isDriverSocketEvent(node)) return true;
    if (RETRIABLE_CONNECTION_CODES.has(errorCode(node))) return true;
    const message = errorMessage(node);
    if (RETRIABLE_CONNECTION_MESSAGES.some((re) => re.test(message))) {
      return true;
    }
  }
  return false;
}

const STATEMENT_TIMEOUT_MESSAGE =
  /canceling statement due to statement timeout/i;

/**
 * Postgres statement_timeout (SQLSTATE 57014).
 * Not a dead connection — `isRetriableDbConnectionError` must stay false.
 */
export function isStatementTimeoutError(err: unknown): boolean {
  for (const node of walkErrorChain(err)) {
    if (errorCode(node) === "57014") return true;
    if (STATEMENT_TIMEOUT_MESSAGE.test(errorMessage(node))) return true;
  }
  return false;
}

/** Stable log fields. Never the wrapped query text (it can carry row values). */
export function statementTimeoutLogFields(err: unknown): {
  code: string;
  message: string;
} {
  let code = "";
  for (const node of walkErrorChain(err)) {
    const nodeCode = errorCode(node);
    if (nodeCode === "57014") code = "57014";
  }
  return {
    code: code || "57014",
    message: "canceling statement due to statement timeout",
  };
}
