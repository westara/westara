import { describe, expect, it } from "vitest";

import {
  captainTwoFactorJwtClaimsFromStatus,
  formatRecoveryCode,
  isCaptainTwoFactorPendingAllowedPath,
  isCaptainTwoFactorPendingSession,
  isCaptainTwoFactorRecoveryCodeReady,
  normalizeRecoveryCodeInput,
} from "./two-factor-shared";

describe("recovery code format", () => {
  it("normalizes dashes and case", () => {
    expect(normalizeRecoveryCodeInput("Abcd-Efg2")).toBe("abcdefg2");
    expect(formatRecoveryCode("abcdefgh")).toBe("abcd-efgh");
    expect(isCaptainTwoFactorRecoveryCodeReady("abcd-efgh")).toBe(true);
    expect(isCaptainTwoFactorRecoveryCodeReady("abcd")).toBe(false);
  });
});

describe("pending session", () => {
  it("treats missing claims as not pending (legacy JWTs)", () => {
    expect(isCaptainTwoFactorPendingSession({})).toBe(false);
    expect(isCaptainTwoFactorPendingSession(null)).toBe(false);
    expect(
      isCaptainTwoFactorPendingSession({
        twoFactorEnabled: false,
        twoFactorSatisfied: true,
      }),
    ).toBe(false);
  });

  it("is pending only when enrolled and not yet satisfied", () => {
    expect(
      isCaptainTwoFactorPendingSession({
        twoFactorEnabled: true,
        twoFactorSatisfied: false,
      }),
    ).toBe(true);
    expect(
      isCaptainTwoFactorPendingSession({
        twoFactorEnabled: true,
        twoFactorSatisfied: true,
      }),
    ).toBe(false);
  });
});

describe("pending allowlist", () => {
  it("allows login, NextAuth, and protected verify; denies product", () => {
    expect(isCaptainTwoFactorPendingAllowedPath("/login")).toBe(true);
    expect(isCaptainTwoFactorPendingAllowedPath("/api/two-factor/verify")).toBe(
      true,
    );
    expect(
      isCaptainTwoFactorPendingAllowedPath("/api/auth/two-factor/verify"),
    ).toBe(true);
    expect(isCaptainTwoFactorPendingAllowedPath("/api/auth/signout")).toBe(
      true,
    );
    expect(isCaptainTwoFactorPendingAllowedPath("/bridge")).toBe(false);
    expect(isCaptainTwoFactorPendingAllowedPath("/api/settings/profile")).toBe(
      false,
    );
    expect(isCaptainTwoFactorPendingAllowedPath("/settings/profile")).toBe(
      false,
    );
  });
});

describe("jwt claims from status", () => {
  it("fails closed when status is unknown", () => {
    expect(captainTwoFactorJwtClaimsFromStatus("unknown")).toEqual({
      twoFactorEnabled: true,
      twoFactorSatisfied: false,
    });
    expect(captainTwoFactorJwtClaimsFromStatus(true)).toEqual({
      twoFactorEnabled: true,
      twoFactorSatisfied: false,
    });
    expect(captainTwoFactorJwtClaimsFromStatus(false)).toEqual({
      twoFactorEnabled: false,
      twoFactorSatisfied: true,
    });
  });

  it("asks a passkey sign-in for no code, and keeps the real status", () => {
    for (const status of [true, false, "unknown"] as const) {
      expect(captainTwoFactorJwtClaimsFromStatus(status, true)).toEqual({
        twoFactorEnabled: status !== false,
        twoFactorSatisfied: true,
      });
    }
  });
});
