import { describe, expect, it } from "vitest";

import {
  CANCELLATION_LEAVE_SIGNED_OUT_HREF,
  cancellationLeaveHref,
  shouldPopCancellationHistory,
} from "@/lib/billing/contract-cancellation-leave";

const origin = "https://app.westara.test";

describe("cancellationLeaveHref", () => {
  it("returns Tarif when signed in and login when signed out", () => {
    expect(cancellationLeaveHref(true)).toBe("/settings/billing");
    expect(cancellationLeaveHref(false)).toBe(
      CANCELLATION_LEAVE_SIGNED_OUT_HREF,
    );
  });
});

describe("shouldPopCancellationHistory", () => {
  it("pops an in-app captain stack", () => {
    expect(
      shouldPopCancellationHistory({
        historyLength: 2,
        referrer: "",
        origin,
        captainStackCanPop: true,
      }),
    ).toBe(true);
  });

  it("pops a same-origin page that is not this form", () => {
    expect(
      shouldPopCancellationHistory({
        historyLength: 2,
        referrer: `${origin}/settings/billing`,
        origin,
        captainStackCanPop: false,
      }),
    ).toBe(true);
  });

  it("does not pop when the previous document is this form", () => {
    expect(
      shouldPopCancellationHistory({
        historyLength: 2,
        referrer: `${origin}/kuendigen`,
        origin,
        captainStackCanPop: false,
      }),
    ).toBe(false);
  });

  it("pops a cross-origin referrer in the same tab", () => {
    expect(
      shouldPopCancellationHistory({
        historyLength: 2,
        referrer: "https://westara.test/plans",
        origin,
        captainStackCanPop: false,
      }),
    ).toBe(true);
  });

  it("uses the fallback href on a cold open", () => {
    expect(
      shouldPopCancellationHistory({
        historyLength: 1,
        referrer: `${origin}/settings/billing`,
        origin,
        captainStackCanPop: true,
      }),
    ).toBe(false);
    expect(
      shouldPopCancellationHistory({
        historyLength: 2,
        referrer: "",
        origin,
        captainStackCanPop: false,
      }),
    ).toBe(false);
  });
});
