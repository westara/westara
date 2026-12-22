import { describe, expect, it } from "vitest";

import {
  appendHouseholdWelcomeDismissed,
  buildHouseholdChromeSnapshot,
  hasDismissedHouseholdWelcome,
  householdWelcomeDialogOpen,
  normalizeHouseholdWelcomeDismissed,
  shouldShowHouseholdRoleWhisper,
  shouldShowHouseholdWelcome,
} from "@/lib/household/household-chrome-shared";

const HH = "11111111-1111-4111-8111-111111111111";
const HH2 = "22222222-2222-4222-8222-222222222222";

describe("household chrome welcome dismiss", () => {
  it("normalizes jsonb junk to unique uuid strings", () => {
    expect(
      normalizeHouseholdWelcomeDismissed([
        HH,
        HH.toUpperCase(),
        "not-a-uuid",
        3,
        HH2,
        null,
      ]),
    ).toEqual([HH, HH2]);
  });

  it("treats dismiss as case-insensitive", () => {
    expect(hasDismissedHouseholdWelcome([HH], HH.toUpperCase())).toBe(true);
    expect(hasDismissedHouseholdWelcome([HH], HH2)).toBe(false);
  });

  it("appends once", () => {
    expect(appendHouseholdWelcomeDismissed([], HH)).toEqual([HH]);
    expect(appendHouseholdWelcomeDismissed([HH], HH)).toEqual([HH]);
  });
});

describe("shouldShowHouseholdWelcome", () => {
  it("shows for invited members until dismissed", () => {
    expect(
      shouldShowHouseholdWelcome({
        isInvitedMember: true,
        householdId: HH,
        dismissedIds: [],
      }),
    ).toBe(true);
    expect(
      shouldShowHouseholdWelcome({
        isInvitedMember: true,
        householdId: HH,
        dismissedIds: [HH],
      }),
    ).toBe(false);
  });

  it("never shows for owners or missing household", () => {
    expect(
      shouldShowHouseholdWelcome({
        isInvitedMember: false,
        householdId: HH,
        dismissedIds: [],
      }),
    ).toBe(false);
    expect(
      shouldShowHouseholdWelcome({
        isInvitedMember: true,
        householdId: null,
        dismissedIds: [],
      }),
    ).toBe(false);
  });
});

describe("householdWelcomeDialogOpen", () => {
  it("follows a later showWelcome without remounting", () => {
    expect(
      householdWelcomeDialogOpen({
        showWelcome: false,
        householdId: HH,
        closedHouseholdId: null,
      }),
    ).toBe(false);
    expect(
      householdWelcomeDialogOpen({
        showWelcome: true,
        householdId: HH,
        closedHouseholdId: null,
      }),
    ).toBe(true);
  });

  it("stays closed for the dismissed household and opens for the next one", () => {
    expect(
      householdWelcomeDialogOpen({
        showWelcome: true,
        householdId: HH,
        closedHouseholdId: HH.toUpperCase(),
      }),
    ).toBe(false);
    expect(
      householdWelcomeDialogOpen({
        showWelcome: true,
        householdId: HH2,
        closedHouseholdId: HH,
      }),
    ).toBe(true);
  });
});

describe("shouldShowHouseholdRoleWhisper", () => {
  it("shows for invitees", () => {
    expect(
      shouldShowHouseholdRoleWhisper({
        isInvitedMember: true,
        isOwner: false,
        memberCount: 1,
      }),
    ).toBe(true);
  });

  it("shows for owners only when the household is shared", () => {
    expect(
      shouldShowHouseholdRoleWhisper({
        isInvitedMember: false,
        isOwner: true,
        memberCount: 1,
      }),
    ).toBe(false);
    expect(
      shouldShowHouseholdRoleWhisper({
        isInvitedMember: false,
        isOwner: true,
        memberCount: 2,
      }),
    ).toBe(true);
  });
});

describe("buildHouseholdChromeSnapshot", () => {
  it("marks invitees for welcome + whisper", () => {
    const snap = buildHouseholdChromeSnapshot({
      householdId: HH,
      householdName: "Müller",
      actorRole: "member",
      ownerId: "owner",
      actorUserId: "invitee",
      memberCount: 2,
      dismissedIds: [],
    });
    expect(snap.isInvitedMember).toBe(true);
    expect(snap.showWelcome).toBe(true);
    expect(snap.showRoleWhisper).toBe(true);
  });

  it("skips welcome after dismiss and skips whisper for solo owners", () => {
    const snap = buildHouseholdChromeSnapshot({
      householdId: HH,
      householdName: "Solo",
      actorRole: "owner",
      ownerId: "owner",
      actorUserId: "owner",
      memberCount: 1,
      dismissedIds: [HH],
    });
    expect(snap.isInvitedMember).toBe(false);
    expect(snap.showWelcome).toBe(false);
    expect(snap.showRoleWhisper).toBe(false);
  });
});
