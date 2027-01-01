import { describe, expect, it } from "vitest";

import { appleNameFromUserField } from "@/lib/auth/apple-name-shared";

const field = (name: unknown) => JSON.stringify({ name, email: "a@b.example" });

describe("appleNameFromUserField", () => {
  it("joins first and last name", () => {
    expect(
      appleNameFromUserField(field({ firstName: " Mia ", lastName: "Berg" })),
    ).toBe("Mia Berg");
    expect(appleNameFromUserField(field({ firstName: "Mia" }))).toBe("Mia");
  });

  it("has none when Apple sends none", () => {
    for (const value of [
      undefined,
      null,
      "",
      "not json",
      "null",
      "{}",
      field(null),
      field({ firstName: " ", lastName: 7 }),
      "x".repeat(2_001),
    ]) {
      expect(appleNameFromUserField(value)).toBeUndefined();
    }
  });

  it("takes no markup or control characters, and at most 80 characters", () => {
    expect(
      appleNameFromUserField(field({ firstName: "<b>Mia\n", lastName: "B" })),
    ).toBe("b Mia B");
    expect(
      appleNameFromUserField(field({ firstName: "x".repeat(200) })),
    ).toHaveLength(80);
  });
});
