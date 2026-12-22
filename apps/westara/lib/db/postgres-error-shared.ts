const SQLSTATE = /^[0-9A-Z]{5}$/;

function errorCodeValue(err: unknown): string {
  if (!err || typeof err !== "object" || !("code" in err)) return "";
  return String((err as { code?: unknown }).code ?? "");
}

/**
 * True for driver / Postgres failures. Domain errors such as EntitlementError
 * use a longer code and must not pick up a rollback cause (that would make
 * connection retry replay a business rejection).
 */
function isDriverOrPostgresError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (SQLSTATE.test(errorCodeValue(err))) return true;
  return (
    /^Failed query:/i.test(err.message) ||
    /timeout exceeded when trying to connect/i.test(err.message) ||
    /not queryable/i.test(err.message) ||
    /connection terminated/i.test(err.message)
  );
}

/**
 * A failed ROLLBACK must not replace the error that aborted the transaction.
 * Returns `original`. When that error is a driver failure with no cause, the
 * rollback failure is attached as `cause`.
 */
export function preserveTransactionError(
  original: unknown,
  rollbackError: unknown,
): unknown {
  if (
    rollbackError != null &&
    original instanceof Error &&
    original.cause == null &&
    isDriverOrPostgresError(original)
  ) {
    original.cause = rollbackError;
  }
  return original;
}

/** Postgres unique_violation (23505), including nested driver `cause`. */

export function isPostgresUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let i = 0; i < 6; i += 1) {
    if (!current || typeof current !== "object") return false;
    if ((current as { code?: string }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

function nodeMessage(node: unknown): string {
  if (node instanceof Error) return node.message;
  if (typeof node === "string") return node;
  return "";
}

function nodeCode(node: unknown): string {
  if (node && typeof node === "object" && "code" in node) {
    return String((node as { code?: unknown }).code ?? "");
  }
  return "";
}

/**
 * Drizzle wraps driver failures as `Failed query: <sql>` and puts the real
 * Postgres/network reason on `cause`. Log the chain, never secrets.
 */
export function formatDbErrorForLog(error: unknown): {
  message: string;
  code?: string;
} {
  const messages: string[] = [];
  let code: string | undefined;
  let current: unknown = error;
  const seen = new Set<unknown>();
  for (let i = 0; i < 8 && current != null && !seen.has(current); i += 1) {
    seen.add(current);
    const nextCode = nodeCode(current);
    if (nextCode && !code) code = nextCode;
    const nextMessage = nodeMessage(current).trim();
    if (nextMessage && !messages.includes(nextMessage)) {
      messages.push(nextMessage.slice(0, 180));
    }
    if (current && typeof current === "object" && "cause" in current) {
      current = (current as { cause: unknown }).cause;
      continue;
    }
    break;
  }
  const message = (messages.join(" | ") || String(error ?? "unknown")).slice(
    0,
    400,
  );
  return code ? { message, code } : { message };
}
