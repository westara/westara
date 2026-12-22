import { describe, expect, it } from "vitest";

import {
  shouldShowHouseholdCollaborationPanels,
  shouldShowHouseholdSettings,
} from "@/lib/household/household-nav-shared";

describe("shouldShowHouseholdSettings", () => {
  it("hides pure Solo/Free owners", () => {
    expect(
      shouldShowHouseholdSettings({
        isSovereign: false,
        householdInvites: false,
        memberCount: 1,
        pendingInviteCount: 0,
        actorRole: "owner",
      }),
    ).toBe(false);
  });

  it("shows Family plan owners ready to invite", () => {
    expect(
      shouldShowHouseholdSettings({
        isSovereign: false,
        householdInvites: true,
        memberCount: 1,
        pendingInviteCount: 0,
        actorRole: "owner",
      }),
    ).toBe(true);
  });

  it("shows non-owners (guests)", () => {
    expect(
      shouldShowHouseholdSettings({
        isSovereign: false,
        householdInvites: true,
        memberCount: 2,
        pendingInviteCount: 0,
        actorRole: "member",
      }),
    ).toBe(true);
  });

  it("shows multi-member even without invite flag", () => {
    expect(
      shouldShowHouseholdSettings({
        isSovereign: false,
        householdInvites: false,
        memberCount: 2,
        pendingInviteCount: 0,
        actorRole: "owner",
      }),
    ).toBe(true);
  });
});

describe("shouldShowHouseholdCollaborationPanels", () => {
  it("hides name/members/permissions for Solo and Free", () => {
    expect(
      shouldShowHouseholdCollaborationPanels({
        isSovereign: false,
        householdInvites: false,
      }),
    ).toBe(false);
  });

  it("shows full panels for Family", () => {
    expect(
      shouldShowHouseholdCollaborationPanels({
        isSovereign: false,
        householdInvites: true,
      }),
    ).toBe(true);
  });

  it("shows full panels for sovereign", () => {
    expect(
      shouldShowHouseholdCollaborationPanels({
        isSovereign: true,
        householdInvites: false,
      }),
    ).toBe(true);
  });
});
