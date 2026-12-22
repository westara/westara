import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const secretState = vi.hoisted(() => ({
  secret: "whsec_test_secret" as string | null,
}));

vi.mock("@/lib/billing/config", () => ({
  getBtcpayWebhookSecret: () => secretState.secret,
}));

import {
  BtcpayWebhookVerificationError,
  computeBtcpayWebhookDigest,
  verifyBtcpayWebhookSignature,
} from "@/lib/billing/btcpay-signature";

describe("btcpay-signature", () => {
  afterEach(() => {
    secretState.secret = "whsec_test_secret";
  });

  it("accepts a valid BTCPAY-SIG header", () => {
    const body = JSON.stringify({
      deliveryId: "del_1",
      type: "InvoiceSettled",
      invoiceId: "inv_1",
    });
    const digest = createHmac("sha256", "whsec_test_secret")
      .update(body)
      .digest("hex");
    expect(() =>
      verifyBtcpayWebhookSignature(body, `sha256=${digest}`),
    ).not.toThrow();
  });

  it("rejects a tampered signature", () => {
    const body = '{"type":"InvoiceSettled"}';
    expect(() =>
      verifyBtcpayWebhookSignature(body, `sha256=${"0".repeat(64)}`),
    ).toThrow(BtcpayWebhookVerificationError);
  });

  it("rejects missing secret and missing header", () => {
    secretState.secret = null;
    expect(() => verifyBtcpayWebhookSignature("{}", "sha256=aa")).toThrow(
      /WEBHOOK_SECRET_NOT_CONFIGURED/,
    );
    secretState.secret = "whsec_test_secret";
    expect(() => verifyBtcpayWebhookSignature("{}", null)).toThrow(
      /MISSING_BTCPAY_SIGNATURE/,
    );
  });

  it("computes digests consistently", () => {
    const body = "hello";
    expect(computeBtcpayWebhookDigest(body, "s")).toBe(
      createHmac("sha256", "s").update(body).digest("hex"),
    );
  });
});
