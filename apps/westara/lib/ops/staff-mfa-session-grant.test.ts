import { describe, expect, it } from "vitest";

import {
  createStaffMfaSessionGrant,
  parseStaffMfaSessionGrant,
  STAFF_MFA_SESSION_GRANT_TTL_MS,
  staffMfaSessionGrantClaimsMatch,
  verifyStaffMfaSessionGrant,
} from "@/lib/ops/staff-mfa-session-grant";

const SECRET = "test-auth-secret-for-mfa-grant";
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const CLAIMS = { enabledAtMs: 1_700_000_000_000, tokenVersion: 3 };

describe("staff MFA session grant", () => {
  it("round-trips a valid grant with claims", () => {
    const now = 1_700_000_000_000;
    const grant = createStaffMfaSessionGrant(USER, SECRET, CLAIMS, now);
    const parsed = parseStaffMfaSessionGrant(grant, USER, SECRET, now + 1000);
    expect(parsed).not.toBeNull();
    expect(parsed?.sub).toBe(USER);
    expect(parsed?.tv).toBe(3);
    expect(parsed?.ea).toBe(CLAIMS.enabledAtMs);
    expect(parsed?.jti.length).toBeGreaterThan(8);
    expect(verifyStaffMfaSessionGrant(grant, USER, SECRET, now + 1000)).toBe(
      true,
    );
  });

  it("mints distinct jti each time", () => {
    const a = parseStaffMfaSessionGrant(
      createStaffMfaSessionGrant(USER, SECRET, CLAIMS),
      USER,
      SECRET,
    );
    const b = parseStaffMfaSessionGrant(
      createStaffMfaSessionGrant(USER, SECRET, CLAIMS),
      USER,
      SECRET,
    );
    expect(a?.jti).not.toBe(b?.jti);
  });

  it("rejects wrong user, secret, tamper, and expiry", () => {
    const now = 1_700_000_000_000;
    const grant = createStaffMfaSessionGrant(USER, SECRET, CLAIMS, now);

    expect(verifyStaffMfaSessionGrant(grant, OTHER, SECRET, now)).toBe(false);
    expect(verifyStaffMfaSessionGrant(grant, USER, "other-secret", now)).toBe(
      false,
    );
    expect(verifyStaffMfaSessionGrant(`${grant}x`, USER, SECRET, now)).toBe(
      false,
    );
    expect(
      verifyStaffMfaSessionGrant(
        grant,
        USER,
        SECRET,
        now + STAFF_MFA_SESSION_GRANT_TTL_MS + 1,
      ),
    ).toBe(false);
    expect(
      verifyStaffMfaSessionGrant(
        grant,
        USER,
        SECRET,
        now + STAFF_MFA_SESSION_GRANT_TTL_MS - 1,
      ),
    ).toBe(true);
    expect(
      verifyStaffMfaSessionGrant(
        grant,
        USER,
        SECRET,
        now + STAFF_MFA_SESSION_GRANT_TTL_MS,
      ),
    ).toBe(false);
  });

  it("rejects empty / malformed grants", () => {
    expect(verifyStaffMfaSessionGrant("", USER, SECRET)).toBe(false);
    expect(verifyStaffMfaSessionGrant("nodot", USER, SECRET)).toBe(false);
    expect(verifyStaffMfaSessionGrant(".", USER, SECRET)).toBe(false);
  });

  it("claimsMatch enforces tokenVersion and enabledAt", () => {
    const grant = createStaffMfaSessionGrant(USER, SECRET, CLAIMS);
    const payload = parseStaffMfaSessionGrant(grant, USER, SECRET);
    expect(payload).not.toBeNull();
    if (!payload) return;

    expect(staffMfaSessionGrantClaimsMatch(payload, CLAIMS)).toBe(true);
    expect(
      staffMfaSessionGrantClaimsMatch(payload, {
        ...CLAIMS,
        tokenVersion: 99,
      }),
    ).toBe(false);
    expect(
      staffMfaSessionGrantClaimsMatch(payload, {
        ...CLAIMS,
        enabledAtMs: (CLAIMS.enabledAtMs ?? 0) + 60_000,
      }),
    ).toBe(false);
    expect(
      staffMfaSessionGrantClaimsMatch(payload, {
        tokenVersion: 3,
        enabledAtMs: null,
      }),
    ).toBe(false);
  });
});
