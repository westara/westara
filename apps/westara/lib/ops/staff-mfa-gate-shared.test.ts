import { describe, expect, it } from "vitest";

import {
  resolveStaffMfaGateFromState,
  staffMfaGateErrorMessage,
} from "@/lib/ops/staff-mfa-gate-shared";

describe("resolveStaffMfaGateFromState", () => {
  it("requires setup when MFA is not enabled", () => {
    expect(
      resolveStaffMfaGateFromState({ mfaEnabled: false, jwtVerified: true }),
    ).toBe("setup_required");
    expect(
      resolveStaffMfaGateFromState({ mfaEnabled: false, jwtVerified: false }),
    ).toBe("setup_required");
  });

  it("requires verification when MFA is enabled but JWT is stale", () => {
    expect(
      resolveStaffMfaGateFromState({ mfaEnabled: true, jwtVerified: false }),
    ).toBe("verify_required");
  });

  it("allows access when MFA is enabled and JWT is verified", () => {
    expect(
      resolveStaffMfaGateFromState({ mfaEnabled: true, jwtVerified: true }),
    ).toBe("ok");
  });
});

describe("staffMfaGateErrorMessage", () => {
  it("maps gate results to user-facing copy", () => {
    expect(staffMfaGateErrorMessage("setup_required")).toBe(
      "MFA setup required",
    );
    expect(staffMfaGateErrorMessage("verify_required")).toBe(
      "MFA verification required",
    );
  });
});
