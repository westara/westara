import { describe, expect, it } from "vitest";

import { isProfileNotFoundError } from "@/lib/captain/profile/profile-not-found-shared";

describe("isProfileNotFoundError", () => {
  it("matches the missing users-row error", () => {
    const err = new Error("PROFILE_NOT_FOUND");
    expect(isProfileNotFoundError(err)).toBe(true);
    if (isProfileNotFoundError(err)) {
      expect(err.message).toBe("PROFILE_NOT_FOUND");
    }
  });

  it("rejects other failures and non-errors", () => {
    expect(isProfileNotFoundError(new Error("db down"))).toBe(false);
    expect(isProfileNotFoundError(new Error("profile not found"))).toBe(false);
    expect(isProfileNotFoundError("PROFILE_NOT_FOUND")).toBe(false);
    expect(isProfileNotFoundError(null)).toBe(false);
    expect(isProfileNotFoundError(undefined)).toBe(false);
  });
});
