import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/entitlements/household", () => ({
  getHouseholdForDataScope: vi.fn(),
}));

vi.mock("@/lib/household/members", () => ({
  listHouseholdMemberUserIds: vi.fn(),
}));

import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import { listHouseholdMemberUserIds } from "@/lib/household/members";

describe("resolveHouseholdLedgerScope", () => {
  beforeEach(() => {
    vi.mocked(getHouseholdForDataScope).mockReset();
    vi.mocked(listHouseholdMemberUserIds).mockReset();
  });

  it("falls back to the actor when there is no household", async () => {
    vi.mocked(getHouseholdForDataScope).mockResolvedValue(null);

    await expect(resolveHouseholdLedgerScope("solo")).resolves.toEqual({
      actorUserId: "solo",
      householdId: null,
      role: "owner",
      isReadOnly: false,
      isInvitedMember: false,
      memberUserIds: ["solo"],
      filter: { kind: "all" },
      filterUserIds: ["solo"],
      writeUserId: "solo",
    });
  });

  it("unions household members on All for the owner", async () => {
    vi.mocked(getHouseholdForDataScope).mockResolvedValue({
      id: "hh-1",
      name: "Family",
      ownerId: "user-owner",
      role: "owner",
    });
    vi.mocked(listHouseholdMemberUserIds).mockResolvedValue([
      "user-owner",
      "user-member",
    ]);

    const scope = await resolveHouseholdLedgerScope("user-owner", {
      kind: "all",
    });
    expect(scope.filterUserIds).toEqual(["user-owner", "user-member"]);
    expect(scope.writeUserId).toBe("user-owner");
    expect(scope.isInvitedMember).toBe(false);
  });

  it("lets a member read All and write only as themselves", async () => {
    vi.mocked(getHouseholdForDataScope).mockResolvedValue({
      id: "hh-1",
      name: "Family",
      ownerId: "user-owner",
      role: "member",
    });
    vi.mocked(listHouseholdMemberUserIds).mockResolvedValue([
      "user-owner",
      "user-member",
    ]);

    const all = await resolveHouseholdLedgerScope("user-member", {
      kind: "all",
    });
    expect(all.filterUserIds).toEqual(["user-owner", "user-member"]);
    expect(all.writeUserId).toBe("user-member");
    expect(all.isInvitedMember).toBe(true);

    const person = await resolveHouseholdLedgerScope("user-member", {
      kind: "person",
      userId: "user-owner",
    });
    expect(person.filterUserIds).toEqual(["user-owner"]);
    expect(person.writeUserId).toBeNull();
  });

  it("marks viewers read-only", async () => {
    vi.mocked(getHouseholdForDataScope).mockResolvedValue({
      id: "hh-1",
      name: "Family",
      ownerId: "user-owner",
      role: "viewer",
    });
    vi.mocked(listHouseholdMemberUserIds).mockResolvedValue([
      "user-owner",
      "user-viewer",
    ]);

    const scope = await resolveHouseholdLedgerScope("user-viewer", {
      kind: "me",
    });
    expect(scope.isReadOnly).toBe(true);
    expect(scope.filterUserIds).toEqual(["user-viewer"]);
    expect(scope.writeUserId).toBeNull();
  });
});
