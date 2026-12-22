import { describe, expect, it } from "vitest";

import {
  defaultDisplayNameFromEmail,
  defaultHouseholdNameFromDisplayName,
  generateOpsTestCaptainPassword,
} from "@/lib/ops/test-captain-provision-shared";

describe("defaultDisplayNameFromEmail", () => {
  it("title-cases the local part", () => {
    expect(defaultDisplayNameFromEmail("ana.k@example.org")).toBe("Ana K");
    expect(defaultDisplayNameFromEmail("max@test.com")).toBe("Max");
  });
});

describe("defaultHouseholdNameFromDisplayName", () => {
  it("appends possessive Household", () => {
    expect(defaultHouseholdNameFromDisplayName("Ana K")).toBe(
      "Household of Ana K",
    );
  });
});

describe("generateOpsTestCaptainPassword", () => {
  it("returns a policy-length secret without the email local part", () => {
    const email = "ana.k@example.org";
    const password = generateOpsTestCaptainPassword(email);
    expect(password.length).toBeGreaterThanOrEqual(10);
    expect(password.toLowerCase()).not.toContain("ana.k");
  });
});
