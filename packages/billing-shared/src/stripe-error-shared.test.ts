import { describe, expect, it } from "vitest";

import {
  isStripePaymentFailureError,
  isStripePortalNotConfiguredError,
  isStripeResourceMissingError,
} from "./stripe-error-shared";

describe("isStripeResourceMissingError", () => {
  it("detects resource_missing codes", () => {
    expect(isStripeResourceMissingError({ code: "resource_missing" })).toBe(
      true,
    );
    expect(
      isStripeResourceMissingError({ raw: { code: "resource_missing" } }),
    ).toBe(true);
  });

  it("detects classic 'No such …' messages", () => {
    expect(
      isStripeResourceMissingError({
        message: "No such subscription: sub_123",
      }),
    ).toBe(true);
    expect(isStripeResourceMissingError("No such customer: cus_x")).toBe(true);
  });

  it("detects 404 with no-such body", () => {
    expect(
      isStripeResourceMissingError({
        statusCode: 404,
        message: "No such price",
      }),
    ).toBe(true);
  });

  it("rejects unrelated failures", () => {
    expect(isStripeResourceMissingError({ code: "card_declined" })).toBe(false);
    expect(isStripeResourceMissingError({ statusCode: 500 })).toBe(false);
    expect(isStripeResourceMissingError(null)).toBe(false);
  });
});

describe("isStripePortalNotConfiguredError", () => {
  it("detects a missing default portal configuration", () => {
    expect(
      isStripePortalNotConfiguredError({
        message:
          "No configuration provided, and your live mode default configuration has not been created.",
      }),
    ).toBe(true);
  });

  it("ignores a missing customer", () => {
    expect(
      isStripePortalNotConfiguredError({
        code: "resource_missing",
        message: "No such customer: 'cus_x'",
      }),
    ).toBe(false);
    expect(isStripePortalNotConfiguredError(null)).toBe(false);
  });
});

describe("isStripePaymentFailureError", () => {
  it("detects declined / payment-required errors", () => {
    expect(isStripePaymentFailureError({ type: "StripeCardError" })).toBe(true);
    expect(isStripePaymentFailureError({ raw: { type: "card_error" } })).toBe(
      true,
    );
    expect(isStripePaymentFailureError({ statusCode: 402 })).toBe(true);
  });

  it("ignores other errors", () => {
    expect(isStripePaymentFailureError(new Error("boom"))).toBe(false);
    expect(isStripePaymentFailureError({ statusCode: 500 })).toBe(false);
    expect(isStripePaymentFailureError(null)).toBe(false);
  });
});
