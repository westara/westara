import { describe, expect, it } from "vitest";

import {
  parseSignupAttribution,
  signupAttributionHasValues,
  signupAttributionToPayload,
  signupAttributionWithoutReferralCode,
} from "./signup-attribution-shared";

describe("signup-attribution-shared", () => {
  it("parses marketing query and drops junk", () => {
    const parsed = parseSignupAttribution(
      new URLSearchParams(
        "plan=saas_family&source=marketing_site&ref=Partner_01&code=SAVE20&utm_source=ad&utm_campaign=../x&evil=1",
      ),
    );
    expect(parsed).toEqual({
      plan: "family",
      source: "marketing_site",
      ref: "partner_01",
      code: "save20",
      utm: { utm_source: "ad" },
    });
    expect(signupAttributionHasValues(parsed)).toBe(true);
    expect(signupAttributionToPayload(parsed)).toEqual({
      plan: "family",
      source: "marketing_site",
      ref: "partner_01",
      code: "save20",
      utm_source: "ad",
    });
  });

  it("drops a referral-shaped ref and keeps a campaign slug", () => {
    const stripped = signupAttributionWithoutReferralCode(
      parseSignupAttribution({ ref: "k7m2qx", code: "save20" }),
    );
    expect(stripped.ref).toBeNull();
    expect(stripped.code).toBe("save20");
    expect(
      signupAttributionWithoutReferralCode(
        parseSignupAttribution({ ref: "partner_01" }),
      ).ref,
    ).toBe("partner_01");
  });

  it("returns empty when nothing valid is present", () => {
    const parsed = parseSignupAttribution({ plan: "nope", ref: "has space" });
    expect(signupAttributionHasValues(parsed)).toBe(false);
    expect(signupAttributionToPayload(parsed)).toBeUndefined();
  });
});
