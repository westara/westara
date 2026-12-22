import { describe, expect, it } from "vitest";

import { staffMfaStatusLabel } from "@/lib/ops/staff-mfa-shared";

describe("staffMfaStatusLabel", () => {
  it("labels each status", () => {
    expect(staffMfaStatusLabel("enabled")).toBe("Enabled");
    expect(staffMfaStatusLabel("pending")).toBe("Setup pending");
    expect(staffMfaStatusLabel("disabled")).toBe("Not set up");
  });
});
