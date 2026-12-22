import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/entitlements/household", () => ({
  getHouseholdForDataScope: vi.fn(),
}));

import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { resolveHouseholdDataScope } from "@/lib/household/data-scope";

describe("resolveHouseholdDataScope", () => {
  beforeEach(() => {
    vi.mocked(getHouseholdForDataScope).mockReset();
  });

  it("uses actor id when user owns the household", async () => {
    vi.mocked(getHouseholdForDataScope).mockResolvedValue({
      id: "hh-1",
      name: "Mine",
      ownerId: "user-owner",
      role: "owner",
    });

    await expect(resolveHouseholdDataScope("user-owner")).resolves.toEqual({
      actorUserId: "user-owner",
      dataUserId: "user-owner",
      householdId: "hh-1",
      role: "owner",
      isReadOnly: false,
      isInvitedMember: false,
    });
  });

  it("keeps invited members on their own user id (no owner remap)", async () => {
    vi.mocked(getHouseholdForDataScope).mockResolvedValue({
      id: "hh-1",
      name: "Family",
      ownerId: "user-owner",
      role: "member",
    });

    await expect(resolveHouseholdDataScope("user-member")).resolves.toEqual({
      actorUserId: "user-member",
      dataUserId: "user-member",
      householdId: "hh-1",
      role: "member",
      isReadOnly: false,
      isInvitedMember: true,
    });
  });

  it("marks viewers read-only", async () => {
    vi.mocked(getHouseholdForDataScope).mockResolvedValue({
      id: "hh-1",
      name: "Family",
      ownerId: "user-owner",
      role: "viewer",
    });

    const scope = await resolveHouseholdDataScope("user-viewer");
    expect(scope.dataUserId).toBe("user-viewer");
    expect(scope.isReadOnly).toBe(true);
    expect(scope.isInvitedMember).toBe(true);
  });

  it("falls back to actor when no household", async () => {
    vi.mocked(getHouseholdForDataScope).mockResolvedValue(null);

    await expect(resolveHouseholdDataScope("solo")).resolves.toEqual({
      actorUserId: "solo",
      dataUserId: "solo",
      householdId: null,
      role: "owner",
      isReadOnly: false,
      isInvitedMember: false,
    });
  });
});
