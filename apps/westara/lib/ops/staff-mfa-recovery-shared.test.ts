import { describe, expect, it } from "vitest";

import {
  formatRecoveryCode,
  isStaffMfaRecoveryCodeReady,
  normalizeRecoveryCodeInput,
} from "@/lib/ops/staff-mfa-recovery-shared";

describe("recovery code helpers", () => {
  it("normalizes dashed input", () => {
    expect(normalizeRecoveryCodeInput("ABCD-EFGH")).toBe("abcdefgh");
  });

  it("formats for display", () => {
    expect(formatRecoveryCode("abcdefgh")).toBe("abcd-efgh");
  });

  it("caps payload at 8 chars while typing/pasting", () => {
    expect(formatRecoveryCode("abcdefghijkl")).toBe("abcd-efgh");
  });

  it("readiness uses normalized length (not display hyphen)", () => {
    expect(isStaffMfaRecoveryCodeReady("abcd-efg")).toBe(false);
    expect(isStaffMfaRecoveryCodeReady("abcd-efgh")).toBe(true);
    expect(isStaffMfaRecoveryCodeReady("abcdefgh")).toBe(true);
  });
});
