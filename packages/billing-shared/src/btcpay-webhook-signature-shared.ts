/**
 * Pure BTCPay webhook signature helpers — no Node crypto dependency required
 * for the hex compare path used in unit tests; Node runtime supplies HMAC.
 */

/** Constant-time equality for equal-length strings (hex digests). */
export function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Parse `BTCPAY-SIG` header value.
 * Expected form: `sha256=<hex>` (BTCPay Greenfield default).
 */
export function parseBtcpaySigHeader(
  header: string | null | undefined,
): string | null {
  if (!header) return null;
  const trimmed = header.trim();
  const match = /^sha256=([a-fA-F0-9]+)$/.exec(trimmed);
  if (!match?.[1]) return null;
  return match[1].toLowerCase();
}

/**
 * Verify a precomputed HMAC-SHA256 hex digest against the BTCPAY-SIG header.
 * Caller supplies expectedHex from HMAC(secret, rawBody).
 */
export function verifyBtcpaySignatureHex(input: {
  header: string | null | undefined;
  expectedHex: string;
}): boolean {
  const provided = parseBtcpaySigHeader(input.header);
  if (!provided) return false;
  const expected = input.expectedHex.trim().toLowerCase();
  if (!/^[a-f0-9]+$/.test(expected)) return false;
  return timingSafeEqualString(provided, expected);
}

/**
 * Build the event id used for idempotency claims.
 * Prefer deliveryId; fall back to type + invoiceId + timestamp.
 */
export function btcpayWebhookEventId(payload: {
  deliveryId?: string | null;
  type?: string | null;
  invoiceId?: string | null;
  timestamp?: number | string | null;
}): string | null {
  const delivery = payload.deliveryId?.trim();
  if (delivery) return delivery;
  const type = payload.type?.trim();
  const invoiceId = payload.invoiceId?.trim();
  if (!type || !invoiceId) return null;
  const ts =
    payload.timestamp == null ? "0" : String(payload.timestamp).trim() || "0";
  return `${type}:${invoiceId}:${ts}`;
}
