import { describe, expect, it } from "vitest";

import {
  buildOpsStaffLoginRedirectPath,
  buildStaffMfaGateRedirectPath,
  isStaffMfaJwtVerified,
  safeOpsCallbackPath,
} from "@/lib/ops/staff-mfa-session-shared";

describe("safeOpsCallbackPath", () => {
  it("defaults to /ops", () => {
    expect(safeOpsCallbackPath(null)).toBe("/ops");
    expect(safeOpsCallbackPath("")).toBe("/ops");
  });

  it("allows ops console destinations", () => {
    expect(safeOpsCallbackPath("/ops/search")).toBe("/ops/search");
    expect(safeOpsCallbackPath("/ops/billing")).toBe("/ops/billing");
  });

  it("blocks ops auth loop paths", () => {
    expect(safeOpsCallbackPath("/ops/mfa")).toBe("/ops");
    expect(safeOpsCallbackPath("/ops/login")).toBe("/ops");
    expect(safeOpsCallbackPath("/ops/mfa?callbackUrl=/ops")).toBe("/ops");
  });

  it("rejects external and unsafe paths", () => {
    expect(safeOpsCallbackPath("//evil.example")).toBe("/ops");
    expect(safeOpsCallbackPath("https://evil.example")).toBe("/ops");
    expect(safeOpsCallbackPath("/\\evil.example")).toBe("/ops");
    expect(safeOpsCallbackPath("/%5Cevil.example")).toBe("/ops");
    expect(safeOpsCallbackPath("/\t/evil.example")).toBe("/ops");
  });
});

describe("buildStaffMfaGateRedirectPath", () => {
  it("appends a sanitized callback", () => {
    expect(buildStaffMfaGateRedirectPath("/ops/search")).toBe(
      "/ops/mfa?callbackUrl=%2Fops%2Fsearch",
    );
  });

  it("drops loop callbacks", () => {
    expect(buildStaffMfaGateRedirectPath("/ops/mfa")).toBe(
      "/ops/mfa?callbackUrl=%2Fops",
    );
  });
});

describe("buildOpsStaffLoginRedirectPath", () => {
  it("appends a sanitized callback", () => {
    expect(buildOpsStaffLoginRedirectPath("/ops/platform")).toBe(
      "/ops/login?callbackUrl=%2Fops%2Fplatform",
    );
  });
});

describe("isStaffMfaJwtVerified", () => {
  it("requires an explicit true flag", () => {
    expect(isStaffMfaJwtVerified({ staffMfaVerified: true })).toBe(true);
    expect(isStaffMfaJwtVerified({ staffMfaVerified: false })).toBe(false);
    expect(isStaffMfaJwtVerified({})).toBe(false);
    expect(isStaffMfaJwtVerified(null)).toBe(false);
    expect(isStaffMfaJwtVerified(undefined)).toBe(false);
  });
});
