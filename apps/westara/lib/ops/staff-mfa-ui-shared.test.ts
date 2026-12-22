import { describe, expect, it } from "vitest";

import { formatRecoveryCode } from "@/lib/ops/staff-mfa-recovery-shared";
import {
  normalizeStaffMfaTotpInput,
  parseOtpauthSecret,
  shouldShowStaffMfaTotpForm,
  staffMfaGateDescription,
} from "@/lib/ops/staff-mfa-ui-shared";

describe("normalizeStaffMfaTotpInput", () => {
  it("keeps digits and caps at 6", () => {
    expect(normalizeStaffMfaTotpInput("12 34-56ab789")).toBe("123456");
  });

  it("handles empty", () => {
    expect(normalizeStaffMfaTotpInput("")).toBe("");
  });
});

describe("formatRecoveryCode (UI typing via recovery-shared)", () => {
  it("formats xxxx-xxxx as user types", () => {
    expect(formatRecoveryCode("ABCD")).toBe("abcd");
    expect(formatRecoveryCode("ABCDE")).toBe("abcd-e");
    expect(formatRecoveryCode("ABCD EFGH")).toBe("abcd-efgh");
  });

  it("collapses multi-hyphen noise", () => {
    expect(formatRecoveryCode("a-b-c-d-efgh")).toBe("abcd-efgh");
  });
});

describe("parseOtpauthSecret", () => {
  it("extracts secret param", () => {
    const uri =
      "otpauth://totp/Captain%20Ops:ops@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Captain%20Ops";
    expect(parseOtpauthSecret(uri)).toBe("JBSWY3DPEHPK3PXP");
  });

  it("returns null for invalid input", () => {
    expect(parseOtpauthSecret(null)).toBeNull();
    expect(parseOtpauthSecret("https://example.com")).toBeNull();
    expect(parseOtpauthSecret("otpauth://totp/Label")).toBeNull();
  });
});

describe("staffMfaGateDescription", () => {
  it("defaults to session verify copy when enabled", () => {
    expect(staffMfaGateDescription("enabled")).toBe(
      "Authenticator app required for operator console access",
    );
  });

  it("uses setup intro before QR", () => {
    expect(staffMfaGateDescription("disabled")).toMatch(
      /One-time authenticator/,
    );
  });

  it("guides pending mid-setup without forcing a new QR", () => {
    expect(staffMfaGateDescription("pending")).toMatch(
      /Enter the 6-digit code/,
    );
  });

  it("uses scan copy when QR is visible", () => {
    expect(staffMfaGateDescription("enabled", { showingQr: true })).toMatch(
      /Scan the QR/,
    );
  });

  it("uses recovery copy", () => {
    expect(staffMfaGateDescription("enabled", { useRecovery: true })).toMatch(
      /recovery code/,
    );
  });

  it("uses neutral copy on status error", () => {
    expect(staffMfaGateDescription("disabled", { statusError: true })).toBe(
      "Could not load MFA status",
    );
  });
});

describe("shouldShowStaffMfaTotpForm", () => {
  const base = {
    useRecovery: false,
    isLoading: false,
    isError: false,
    showQr: false,
  };

  it("shows for enabled session verify", () => {
    expect(shouldShowStaffMfaTotpForm({ ...base, status: "enabled" })).toBe(
      true,
    );
  });

  it("shows for pending without QR (refresh mid-setup)", () => {
    expect(
      shouldShowStaffMfaTotpForm({
        ...base,
        status: "pending",
        showQr: false,
      }),
    ).toBe(true);
  });

  it("hides for disabled without QR", () => {
    expect(
      shouldShowStaffMfaTotpForm({
        ...base,
        status: "disabled",
        showQr: false,
      }),
    ).toBe(false);
  });

  it("shows for disabled once QR is visible", () => {
    expect(
      shouldShowStaffMfaTotpForm({
        ...base,
        status: "disabled",
        showQr: true,
      }),
    ).toBe(true);
  });

  it("hides while loading, error, or recovery mode", () => {
    expect(
      shouldShowStaffMfaTotpForm({
        ...base,
        status: "enabled",
        isLoading: true,
      }),
    ).toBe(false);
    expect(
      shouldShowStaffMfaTotpForm({
        ...base,
        status: "enabled",
        isError: true,
      }),
    ).toBe(false);
    expect(
      shouldShowStaffMfaTotpForm({
        ...base,
        status: "enabled",
        useRecovery: true,
      }),
    ).toBe(false);
  });
});
