import { describe, expect, it } from "vitest";

import {
  isReferralRewardPending,
  isReferralRewardsFlagOn,
  monthlyPriceFromPlanLine,
} from "./referral-benefits-shared";

describe("referralRewards flag", () => {
  it("is OFF by default and for anything but true/1", () => {
    expect(isReferralRewardsFlagOn(undefined)).toBe(false);
    expect(isReferralRewardsFlagOn("")).toBe(false);
    expect(isReferralRewardsFlagOn("false")).toBe(false);
    expect(isReferralRewardsFlagOn("yes")).toBe(false);
    expect(isReferralRewardsFlagOn("true")).toBe(true);
    expect(isReferralRewardsFlagOn("1")).toBe(true);
    expect(isReferralRewardsFlagOn("0")).toBe(false);
    expect(isReferralRewardsFlagOn("no")).toBe(false);
    expect(isReferralRewardsFlagOn(" TRUE ")).toBe(true);
  });
});

describe("monthlyPriceFromPlanLine", () => {
  it("takes the monthly amount from the plan catalog line", () => {
    expect(monthlyPriceFromPlanLine("€12.99/mo · €99/yr")).toBe("€12.99");
    expect(monthlyPriceFromPlanLine("17,99 €/мес · 139 €/год")).toBe("17,99 €");
  });
});

describe("isReferralRewardPending", () => {
  it("is true for Free and trial only", () => {
    expect(
      isReferralRewardPending({ planId: "saas_free", billingMode: "none" }),
    ).toBe(true);
    expect(
      isReferralRewardPending({ planId: "saas_pro", billingMode: "trial" }),
    ).toBe(true);
    expect(
      isReferralRewardPending({
        planId: "saas_pro",
        billingMode: "subscription",
      }),
    ).toBe(false);
    expect(isReferralRewardPending(null)).toBe(false);
  });
});
