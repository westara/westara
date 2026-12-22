import { describe, expect, it } from "vitest";

import { householdGivenName } from "@/lib/household/household-shared";

describe("householdGivenName", () => {
  it("keeps the first token", () => {
    expect(householdGivenName("Anna Schmidt")).toBe("Anna");
    expect(householdGivenName("Max")).toBe("Max");
  });
});
