/**
 * Transport and indexer errors that should fail over or finish as a partial
 * sync. Malformed bodies stay hard failures.
 *
 * Undici surfaces a dropped socket as `TypeError: fetch failed`. The abort or
 * reset lives on `cause`, so a message-only check misses it and the balance
 * walk stamps the connection `error` instead of hopping host.
 */

const HARD_ESPLORA_BALANCE_ERRORS = new Set([
  "ESPLORA_JSON_INVALID",
  "ESPLORA_REDIRECT_BLOCKED",
  "ESPLORA_RESPONSE_TOO_LARGE",
  "ESPLORA_TIP_INVALID",
  "SSRF_BLOCKED",
]);

const NETWORK_CAUSE_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "ENOTFOUND",
  "ECONNREFUSED",
  "EAI_AGAIN",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "ABORT_ERR",
]);

const BUSY_MESSAGE =
  /aborted|timeout|fetch failed|network error|socket hang up|other side closed|econnreset/i;

type ErrorNode = {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  cause?: unknown;
};

function asErrorNode(err: unknown): ErrorNode | null {
  if (!err || typeof err !== "object") return null;
  return err as ErrorNode;
}

function nodeText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * 429, 503, and 5xx are busy: failover hops, and the history scan checkpoints.
 * 400 and 404 are the server's answer. They retry twice, then fail the sync.
 */
function esploraHttpStatusIsBusy(message: string): boolean {
  const status = /^ESPLORA_HTTP_(\d{3})$/.exec(message);
  const code = status?.[1] ? Number(status[1]) : Number.NaN;
  if (!Number.isInteger(code)) return false;
  if (code === 429 || code === 503) return true;
  return code >= 500 && code <= 599;
}

/** True when this node, ignoring its cause, is a dropped socket or abort. */
function nodeIsTransport(node: ErrorNode): boolean {
  const name = nodeText(node.name);
  if (name === "AbortError" || name === "TimeoutError") return true;
  if (name === "TypeError" && /fetch failed/i.test(nodeText(node.message))) {
    return true;
  }
  if (NETWORK_CAUSE_CODES.has(nodeText(node.code))) return true;
  return /timeout|aborted|fetch failed|network error|socket hang up|other side closed|econnreset/i.test(
    nodeText(node.message),
  );
}

/**
 * Walks `cause` for a dropped socket or abort. HTTP 429 and 5xx are not
 * transport — those stay on the XBT host until the status check says otherwise.
 */
export function isEsploraTransportCause(err: unknown): boolean {
  let node: unknown = err;
  for (let depth = 0; depth < 5 && node; depth++) {
    const current = asErrorNode(node);
    if (!current) return false;
    if (nodeIsTransport(current)) return true;
    node = current.cause;
  }
  return false;
}

/** True when this node, ignoring its cause, is a transport / rate-limit failure. */
function nodeIsBusy(node: ErrorNode): boolean {
  const name = nodeText(node.name);
  if (name === "AbortError" || name === "TimeoutError") return true;
  const code = nodeText(node.code);
  if (NETWORK_CAUSE_CODES.has(code)) return true;
  const message = nodeText(node.message);
  if (message === "ESPLORA_FETCH_FAILED" || esploraHttpStatusIsBusy(message)) {
    return true;
  }
  if (message.includes("429") || message.includes("503")) return true;
  return BUSY_MESSAGE.test(message);
}

export function isEsploraBalanceBusyError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (HARD_ESPLORA_BALANCE_ERRORS.has(err.message)) return false;
  let node: unknown = err;
  for (let depth = 0; depth < 5 && node; depth++) {
    const current = asErrorNode(node);
    if (!current) return false;
    if (nodeIsBusy(current)) return true;
    node = current.cause;
  }
  return false;
}

/**
 * One address in the UTXO balance walk failed.
 * Busy, or past the tick budget, checkpoints. SHA-256 also checkpoints a hard
 * body (4xx, invalid JSON, and the rest): the last stored balance stays, and
 * the next tick resumes. Bitcoin XBT still fails the sync on that hard body.
 */
export function btcWatchBalanceFetchFailure(
  err: unknown,
  nowMs: number,
  deadlineMs: number,
  chain: "bitcoin" | "xbt",
): "partial" | "hard" {
  if (nowMs >= deadlineMs) return "partial";
  if (isEsploraBalanceBusyError(err)) return "partial";
  if (chain === "bitcoin") return "partial";
  return "hard";
}

/**
 * One address in the history scan failed.
 * Busy means the Esplora client already retried and walked failover hosts.
 * Checkpoint and yield the tick. A hard body error retries twice, then fails
 * the sync. Past the tick budget, always checkpoint — never stamp `error`.
 */
export function btcWatchAddressScanFailure(
  err: unknown,
  consecutiveFailures: number,
  nowMs: number,
  deadlineMs: number,
): "partial" | "retry" | "hard" {
  if (nowMs >= deadlineMs) return "partial";
  if (isEsploraBalanceBusyError(err)) return "partial";
  if (consecutiveFailures >= 3) return "hard";
  return "retry";
}

/**
 * Hostname only: no scheme, path, userinfo, or port. Drops values that
 * look like an address or an extended public key.
 */
function sanitizeLogHostname(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const host = value.trim().toLowerCase().replace(/\.$/, "");
  if (!host || host.length > 253) return undefined;
  if (
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(
      host,
    )
  ) {
    return undefined;
  }
  if (/^(bc1|tb1|bcrt1|xpub|ypub|zpub|tpub)/i.test(host)) return undefined;
  return host;
}

function esploraLogHostname(err: unknown): string | undefined {
  let node: unknown = err;
  for (let depth = 0; depth < 5 && node; depth++) {
    const current = asErrorNode(node);
    if (!current) break;
    const host = sanitizeLogHostname((current as { host?: unknown }).host);
    if (host) return host;
    node = current.cause;
  }
  return undefined;
}

/** Safe log fields. No URL, address, xpub, or response body. */
export function esploraTransportLogFields(err: unknown): {
  err: string;
  errName?: string;
  errCause?: string;
  host?: string;
} {
  const message = err instanceof Error ? err.message : "error";
  const name = err instanceof Error ? err.name : "";
  let cause = "";
  let node: unknown = err instanceof Error ? err.cause : undefined;
  for (let depth = 0; depth < 4 && node; depth++) {
    const current = asErrorNode(node);
    if (!current) break;
    const bit = nodeText(current.code) || nodeText(current.name);
    if (bit) {
      cause = bit.slice(0, 48);
      break;
    }
    node = current.cause;
  }
  const host = esploraLogHostname(err);
  return {
    err: message.slice(0, 120),
    ...(name && name !== "Error" ? { errName: name.slice(0, 40) } : {}),
    ...(cause ? { errCause: cause } : {}),
    ...(host ? { host } : {}),
  };
}
