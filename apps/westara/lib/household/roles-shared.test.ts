import { describe, expect, it } from "vitest";

import {
  assignableRolesForActor,
  canActorChangeMemberRole,
  canActorRemoveMember,
  canEndHouseholdSharing,
  canLeaveHousehold,
  canManageInvites,
  canManageMembers,
  hasMinRole,
  normalizeHouseholdRole,
} from "@/lib/household/roles-shared";

describe("household roles", () => {
  it("normalizes unknown roles to viewer", () => {
    expect(normalizeHouseholdRole("guest")).toBe("viewer");
    expect(normalizeHouseholdRole("admin")).toBe("admin");
  });

  it("never trusts a stored owner role (ownership is households.owner_id)", () => {
    expect(normalizeHouseholdRole("owner")).toBe("viewer");
  });

  it("admins may only assign member/viewer, owners any invite role", () => {
    expect(assignableRolesForActor("admin")).toEqual(["member", "viewer"]);
    expect(assignableRolesForActor("owner")).toEqual([
      "admin",
      "member",
      "viewer",
    ]);
    expect(assignableRolesForActor("member")).toEqual([]);
  });

  it("ranks roles for permission checks", () => {
    expect(hasMinRole("owner", "admin")).toBe(true);
    expect(hasMinRole("admin", "owner")).toBe(false);
    expect(hasMinRole("member", "admin")).toBe(false);
    expect(hasMinRole("viewer", "viewer")).toBe(true);
  });

  it("gates member and invite management to admin+", () => {
    expect(canManageMembers("owner")).toBe(true);
    expect(canManageMembers("admin")).toBe(true);
    expect(canManageMembers("member")).toBe(false);
    expect(canManageInvites("viewer")).toBe(false);
  });

  it("blocks role changes on owners and self", () => {
    expect(
      canActorChangeMemberRole({
        actorRole: "owner",
        actorUserId: "a",
        targetUserId: "b",
        targetRole: "member",
        targetIsOwner: true,
      }),
    ).toBe(false);
    expect(
      canActorChangeMemberRole({
        actorRole: "owner",
        actorUserId: "a",
        targetUserId: "a",
        targetRole: "owner",
        targetIsOwner: true,
      }),
    ).toBe(false);
  });

  it("prevents admins from removing other admins", () => {
    expect(
      canActorRemoveMember({
        actorRole: "admin",
        actorUserId: "a",
        targetUserId: "b",
        targetRole: "admin",
        targetIsOwner: false,
      }),
    ).toBe(false);
  });

  it("allows non-owners to leave", () => {
    expect(canLeaveHousehold("member", false)).toBe(true);
    expect(canLeaveHousehold("owner", true)).toBe(false);
  });

  it("allows the owner to end sharing when seats or invites exist", () => {
    expect(
      canEndHouseholdSharing({
        actorRole: "owner",
        memberCount: 2,
        pendingInviteCount: 0,
      }),
    ).toBe(true);
    expect(
      canEndHouseholdSharing({
        actorRole: "owner",
        memberCount: 1,
        pendingInviteCount: 1,
      }),
    ).toBe(true);
    expect(
      canEndHouseholdSharing({
        actorRole: "admin",
        memberCount: 2,
        pendingInviteCount: 0,
      }),
    ).toBe(false);
    expect(
      canEndHouseholdSharing({
        actorRole: "owner",
        memberCount: 1,
        pendingInviteCount: 0,
      }),
    ).toBe(false);
  });
});
