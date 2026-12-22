import { describe, expect, it } from "vitest";

import {
  btcpayWebhookEventId,
  parseBtcpaySigHeader,
  timingSafeEqualString,
  verifyBtcpaySignatureHex,
} from "./btcpay-webhook-signature-shared";

describe("btcpay-webhook-signature-shared", () => {
  it("parses sha256= hex headers", () => {
    expect(parseBtcpaySigHeader("sha256=AbCdEf")).toBe("abcdef");
    expect(parseBtcpaySigHeader("sha256=")).toBeNull();
    expect(parseBtcpaySigHeader(null)).toBeNull();
    expect(parseBtcpaySigHeader("md5=abc")).toBeNull();
  });

  it("verifies matching digests in constant-time", () => {
    const hex = "a".repeat(64);
    expect(
      verifyBtcpaySignatureHex({
        header: `sha256=${hex}`,
        expectedHex: hex,
      }),
    ).toBe(true);
    expect(
      verifyBtcpaySignatureHex({
        header: `sha256=${"b".repeat(64)}`,
        expectedHex: hex,
      }),
    ).toBe(false);
  });

  it("timingSafeEqualString rejects length mismatch", () => {
    expect(timingSafeEqualString("aa", "a")).toBe(false);
    expect(timingSafeEqualString("ab", "ab")).toBe(true);
  });

  it("builds delivery-based event ids", () => {
    expect(
      btcpayWebhookEventId({
        deliveryId: "del_1",
        type: "InvoiceSettled",
        invoiceId: "inv_1",
      }),
    ).toBe("del_1");
    expect(
      btcpayWebhookEventId({
        type: "InvoiceSettled",
        invoiceId: "inv_1",
        timestamp: 99,
      }),
    ).toBe("InvoiceSettled:inv_1:99");
    expect(btcpayWebhookEventId({ type: "InvoiceSettled" })).toBeNull();
  });
});
