import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/entitlements/household", () => ({
  getHouseholdForDataScope: vi.fn(),
}));

vi.mock("@/lib/household/members", () => ({
  listHouseholdMemberUserIds: vi.fn(),
}));

import { resolveAiScope } from "@/lib/captain/ai/ai-scope";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { listHouseholdMemberUserIds } from "@/lib/household/members";

describe("resolveAiScope", () => {
  beforeEach(() => {
    vi.mocked(getHouseholdForDataScope).mockReset();
    vi.mocked(listHouseholdMemberUserIds).mockReset();
  });

  it("falls back to the actor when there is no household", async () => {
    vi.mocked(getHouseholdForDataScope).mockResolvedValue(null);

    await expect(resolveAiScope("solo", "de")).resolves.toMatchObject({
      actorUserId: "solo",
      memberUserIds: ["solo"],
      filter: "me",
      personUserId: null,
      filterUserIds: ["solo"],
      isReadOnly: false,
      locale: "de",
      writeUserId: "solo",
      role: "owner",
    });
  });

  it("unions entitled members on All", async () => {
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

    const scope = await resolveAiScope("user-owner", "en", { kind: "all" });
    expect(scope.filter).toBe("all");
    expect(scope.filterUserIds).toEqual(["user-owner", "user-member"]);
    expect(scope.memberUserIds).toEqual(["user-owner", "user-member"]);
    expect(scope.writeUserId).toBe("user-owner");
    expect(scope.isReadOnly).toBe(false);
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

    const scope = await resolveAiScope("user-viewer", "en", { kind: "me" });
    expect(scope.isReadOnly).toBe(true);
    expect(scope.filterUserIds).toEqual(["user-viewer"]);
    expect(scope.writeUserId).toBeNull();
    expect(scope.role).toBe("viewer");
  });
});
