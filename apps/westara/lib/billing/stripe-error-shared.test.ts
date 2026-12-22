import { describe, expect, it } from "vitest";

import { isStripeResourceMissingError } from "@/lib/billing/stripe-error-shared";

describe("isStripeResourceMissingError", () => {
  it("detects Stripe resource_missing code", () => {
    expect(
      isStripeResourceMissingError({
        code: "resource_missing",
        message: "No such subscription: 'sub_x'",
      }),
    ).toBe(true);
  });

  it("detects nested raw code from Stripe SDK shape", () => {
    expect(
      isStripeResourceMissingError({
        type: "StripeInvalidRequestError",
        raw: { code: "resource_missing", message: "No such subscription" },
      }),
    ).toBe(true);
  });

  it("detects message-only missing subscription", () => {
    expect(
      isStripeResourceMissingError(
        new Error("No such subscription: 'sub_vitest_archive_hh'"),
      ),
    ).toBe(true);
  });

  it("rejects unrelated Stripe errors", () => {
    expect(
      isStripeResourceMissingError({
        code: "card_declined",
        message: "Your card was declined.",
      }),
    ).toBe(false);
    expect(isStripeResourceMissingError(new Error("rate_limit"))).toBe(false);
  });
});
