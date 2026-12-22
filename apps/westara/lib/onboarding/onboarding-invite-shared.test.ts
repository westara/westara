import { describe, expect, it } from "vitest";

import { resolveOnboardingPartnerInvite } from "@/lib/onboarding/onboarding-invite-shared";

describe("resolveOnboardingPartnerInvite", () => {
  it("skips blank emails", () => {
    expect(
      resolveOnboardingPartnerInvite({ partnerEmail: "  ", canInvite: true }),
    ).toEqual({ status: "empty" });
  });

  it("locks invites when the plan cannot share", () => {
    expect(
      resolveOnboardingPartnerInvite({
        partnerEmail: "partner@example.com",
        canInvite: false,
      }),
    ).toEqual({ status: "plan_locked" });
  });

  it("normalizes a sendable email when entitled", () => {
    expect(
      resolveOnboardingPartnerInvite({
        partnerEmail: "  Partner@Example.com ",
        canInvite: true,
      }),
    ).toEqual({ status: "ready", email: "partner@example.com" });
  });

  it("never sends a partner invite for a seated family invitee", () => {
    expect(
      resolveOnboardingPartnerInvite({
        partnerEmail: "partner@example.com",
        canInvite: true,
        seatedAsInvitee: true,
      }),
    ).toEqual({ status: "empty" });
  });
});
