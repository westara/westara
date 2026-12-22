import { describe, expect, it } from "vitest";
import { checkoutFailureAllowsRetry } from "./checkout-outcome-shared";
import {
  checkoutHttpsOrigin,
  validateCheckoutRedirectUrl,
} from "./checkout-redirect-shared";

const appOrigin = "https://app.example.test";
const trustedBtcpayOrigin = "https://pay.example.test";

describe("checkout failure side-effect boundary", () => {
  it.each(["VALIDATION_ERROR", "WITHDRAWAL_CONSENT_REQUIRED"])(
    "allows only known pre-provider 400 validation: %s",
    (code) => {
      expect(checkoutFailureAllowsRetry({ status: 400, code })).toBe(true);
      expect(checkoutFailureAllowsRetry({ status: 500, code })).toBe(false);
    },
  );
  it.each([
    "CHECKOUT_SESSION_FAILED",
    "SUBSCRIPTION_SYNC_FAILED",
    "BTCPAY_CHECKOUT_LINK_MISSING",
    "UNKNOWN",
    undefined,
  ])("does not equate a 400 with safe retry: %s", (code) => {
    expect(checkoutFailureAllowsRetry({ status: 400, code })).toBe(false);
  });
});

describe("rail-aware checkout redirect validation", () => {
  it.each([
    "https://checkout.stripe.com/c/pay/cs_test_fixture#fragment",
    "https://billing.stripe.com/p/session_fixture",
  ])("accepts Stripe Checkout and portal: %s", (value) => {
    expect(
      validateCheckoutRedirectUrl(value, {
        paymentMethod: "stripe",
        appOrigin,
      }),
    ).toBe(value);
  });
  it.each([
    undefined,
    null,
    false,
    123,
    {},
    [],
    "",
    " ",
    " https://checkout.stripe.com/c/pay/test",
    "https://checkout.stripe.com/c/pay/test ",
    "https://checkout.stripe.com/c/pay/a b",
    "https://checkout.stripe.com/c/pay/%0A",
    "https://checkout.stripe.com/c/pay/%zz",
    "javascript:alert(1)",
    "data:text/html,test",
    "file:///tmp/test",
    "http://checkout.stripe.com/c/pay/test",
    "//checkout.stripe.com/c/pay/test",
    "https:checkout.stripe.com/c/pay/test",
    "https:////checkout.stripe.com/c/pay/test",
    "https://checkout.stripe.com.evil.test/c/pay/test",
    "https://evil.test/pay",
    "https://user:password@checkout.stripe.com/c/pay/test",
    "https://checkout.stripe.com:444/c/pay/test",
    "/settings/billing?next=https://evil.test",
    "/redirect",
    "/\\evil.test",
    "https://checkout.stripe.com\\@evil.test",
  ])("rejects invalid or untrusted URL %j on both rails", (value) => {
    for (const paymentMethod of ["stripe", "btcpay"] as const) {
      expect(
        validateCheckoutRedirectUrl(value, {
          paymentMethod,
          appOrigin,
          trustedBtcpayOrigin,
        }),
      ).toBeNull();
    }
  });
  it("accepts BTCPay only at its explicitly configured HTTPS origin", () => {
    const value = "https://pay.example.test/i/invoice_test";
    expect(
      validateCheckoutRedirectUrl(value, {
        paymentMethod: "btcpay",
        appOrigin,
        trustedBtcpayOrigin,
      }),
    ).toBe(value);
    expect(
      validateCheckoutRedirectUrl(value, {
        paymentMethod: "btcpay",
        appOrigin,
      }),
    ).toBeNull();
    expect(
      validateCheckoutRedirectUrl(value, {
        paymentMethod: "stripe",
        appOrigin,
        trustedBtcpayOrigin,
      }),
    ).toBeNull();
    expect(
      validateCheckoutRedirectUrl("https://checkout.stripe.com/c/pay/test", {
        paymentMethod: "btcpay",
        appOrigin,
        trustedBtcpayOrigin,
      }),
    ).toBeNull();
    expect(
      validateCheckoutRedirectUrl("http://pay.example.test/i/invoice_test", {
        paymentMethod: "btcpay",
        appOrigin,
        trustedBtcpayOrigin: "http://pay.example.test",
      }),
    ).toBeNull();
  });
  it.each([
    "/settings/billing/bitcoin?invoice=invoice_test",
    "https://app.example.test/settings/billing/bitcoin?invoice=invoice_test",
  ])("accepts only the explicit same-app Bitcoin destination: %s", (value) => {
    expect(
      validateCheckoutRedirectUrl(value, {
        paymentMethod: "btcpay",
        appOrigin,
      }),
    ).toBe("/settings/billing/bitcoin?invoice=invoice_test");
    expect(
      validateCheckoutRedirectUrl(value, {
        paymentMethod: "stripe",
        appOrigin,
      }),
    ).toBeNull();
  });
  it("permits the same internal destination on an explicitly trusted localhost origin, not an external HTTP provider", () => {
    expect(
      validateCheckoutRedirectUrl(
        "/settings/billing/bitcoin?invoice=invoice_test",
        { paymentMethod: "btcpay", appOrigin: "http://localhost:3103" },
      ),
    ).toBe("/settings/billing/bitcoin?invoice=invoice_test");
    expect(
      validateCheckoutRedirectUrl(
        "https://evil.test/settings/billing/bitcoin",
        { paymentMethod: "btcpay", appOrigin },
      ),
    ).toBeNull();
  });
  it("serializes only a validated public origin from configured BTCPay URL", () => {
    expect(
      checkoutHttpsOrigin(
        "https://pay.example.test/btcpay?config=ignored#ignored",
      ),
    ).toBe(trustedBtcpayOrigin);
    expect(
      checkoutHttpsOrigin("https://user:password@pay.example.test"),
    ).toBeNull();
    expect(checkoutHttpsOrigin("javascript:alert(1)")).toBeNull();
    expect(checkoutHttpsOrigin("http://pay.example.test")).toBeNull();
  });
});
