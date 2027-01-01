import { beforeEach, describe, expect, it, vi } from "vitest";

import { keepNameFromLinkedProvider } from "@/lib/auth/oauth-linked-name";
import { PLACEHOLDER_DISPLAY_NAME } from "@/lib/captain/profile/placeholder-name-shared";

const profile = vi.hoisted(() => ({
  getCaptainProfile: vi.fn(),
  updateCaptainProfile: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/captain/profile", () => profile);

beforeEach(() => {
  vi.resetAllMocks();
  profile.getCaptainProfile.mockResolvedValue({ displayName: "" });
});

describe("the name of a linked Google or Apple account", () => {
  it.each(["", PLACEHOLDER_DISPLAY_NAME])(
    "is taken when the profile has none (%j)",
    async (displayName) => {
      profile.getCaptainProfile.mockResolvedValue({ displayName });
      await keepNameFromLinkedProvider("u1", " Test Person ");
      expect(profile.updateCaptainProfile).toHaveBeenCalledExactlyOnceWith(
        "u1",
        { displayName: "Test Person" },
      );
    },
  );

  it("never replaces a name", async () => {
    profile.getCaptainProfile.mockResolvedValue({ displayName: "Kept" });
    await keepNameFromLinkedProvider("u1", "Test Person");
    expect(profile.updateCaptainProfile).not.toHaveBeenCalled();
  });

  it("does nothing without one, and shortens a long one", async () => {
    await keepNameFromLinkedProvider("u1", undefined);
    expect(profile.getCaptainProfile).not.toHaveBeenCalled();
    await keepNameFromLinkedProvider("u1", "x".repeat(200));
    expect(profile.updateCaptainProfile).toHaveBeenCalledWith("u1", {
      displayName: "x".repeat(80),
    });
  });

  it("never breaks the link", async () => {
    profile.updateCaptainProfile.mockRejectedValue(new Error("down"));
    await expect(
      keepNameFromLinkedProvider("u1", "Test Person"),
    ).resolves.toBeUndefined();
  });
});
