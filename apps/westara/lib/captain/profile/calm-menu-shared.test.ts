import { describe, expect, it } from "vitest";

import {
  offersCalmInvite,
  offersCalmUpgrade,
  resolveCalmPlanLabel,
} from "@/lib/captain/profile/calm-menu-shared";

describe("plan under the household name", () => {
  it.each([
    ["saas_free", "none", "free"],
    ["saas_pro", "paid", "solo"],
    ["saas_family", "paid", "family"],
    ["saas_pro", "trial", "soloTrial"],
  ] as const)("%s (%s) reads as %s", (planId, billingMode, label) => {
    expect(
      resolveCalmPlanLabel({
        isSaas: true,
        entitlements: { planId, billingMode } as never,
      }),
    ).toBe(label);
  });

  it("is absent on a self-hosted install and while it is unknown", () => {
    expect(
      resolveCalmPlanLabel({
        isSaas: false,
        entitlements: { planId: "saas_pro", billingMode: "paid" } as never,
      }),
    ).toBeNull();
    expect(
      resolveCalmPlanLabel({ isSaas: true, entitlements: null }),
    ).toBeNull();
  });
});

describe("Upgrade", () => {
  const owner = { isInvitedMember: false };
  it("is offered to the owner below Family", () => {
    expect(offersCalmUpgrade({ plan: "free", household: owner })).toBe(true);
    expect(offersCalmUpgrade({ plan: "soloTrial", household: owner })).toBe(
      true,
    );
  });
  it("is not offered on Family, self-hosted, or to an invited member", () => {
    expect(offersCalmUpgrade({ plan: "family", household: owner })).toBe(false);
    expect(offersCalmUpgrade({ plan: null, household: owner })).toBe(false);
    expect(
      offersCalmUpgrade({ plan: "free", household: { isInvitedMember: true } }),
    ).toBe(false);
  });
});

describe("Invite partner", () => {
  it("is for the owner only", () => {
    expect(
      offersCalmInvite({ actorRole: "owner", isInvitedMember: false }),
    ).toBe(true);
    expect(
      offersCalmInvite({ actorRole: "viewer", isInvitedMember: true }),
    ).toBe(false);
    expect(offersCalmInvite(null)).toBe(false);
  });
});
