import "server-only";

import { createHmac } from "node:crypto";
import { verifyBtcpaySignatureHex } from "@/lib/billing/btcpay-webhook-signature-shared";
import { getBtcpayWebhookSecret } from "@/lib/billing/config";

export class BtcpayWebhookVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BtcpayWebhookVerificationError";
  }
}

/** HMAC-SHA256 hex of raw body using BTCPAY_WEBHOOK_SECRET. */
export function computeBtcpayWebhookDigest(
  rawBody: string | Buffer,
  secret: string,
): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

/**
 * Verify `BTCPAY-SIG: sha256=<hex>` against HMAC-SHA256(secret, rawBody).
 * Uses constant-time compare on the hex digests.
 */
export function verifyBtcpayWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
): void {
  const secret = getBtcpayWebhookSecret();
  if (!secret) {
    throw new BtcpayWebhookVerificationError("WEBHOOK_SECRET_NOT_CONFIGURED");
  }
  if (!signatureHeader) {
    throw new BtcpayWebhookVerificationError("MISSING_BTCPAY_SIGNATURE");
  }

  const expectedHex = computeBtcpayWebhookDigest(rawBody, secret);
  const ok = verifyBtcpaySignatureHex({
    header: signatureHeader,
    expectedHex,
  });
  if (!ok) {
    throw new BtcpayWebhookVerificationError("BTCPAY_SIGNATURE_INVALID");
  }
}
