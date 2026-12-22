import { describe, expect, it } from "vitest";

import {
  captainTwoFactorSessionGrantClaimsMatch,
  createCaptainTwoFactorSessionGrant,
  parseCaptainTwoFactorSessionGrant,
} from "./two-factor-session-grant";

const SECRET = "test-auth-secret-not-for-prod";
const USER = "11111111-1111-4111-8111-111111111111";

describe("captain two-factor session grant", () => {
  it("round-trips a valid grant", () => {
    const now = 1_700_000_000_000;
    const grant = createCaptainTwoFactorSessionGrant(
      USER,
      SECRET,
      { enabledAtMs: now - 1000, tokenVersion: 3 },
      now,
    );
    const parsed = parseCaptainTwoFactorSessionGrant(
      grant,
      USER,
      SECRET,
      now + 1000,
    );
    expect(parsed).not.toBeNull();
    if (!parsed) return;
    expect(parsed.sub).toBe(USER);
    expect(parsed.tv).toBe(3);
    expect(
      captainTwoFactorSessionGrantClaimsMatch(parsed, {
        enabledAtMs: now - 1000,
        tokenVersion: 3,
      }),
    ).toBe(true);
  });

  it("rejects wrong user, secret, or expiry", () => {
    const now = 1_700_000_000_000;
    const grant = createCaptainTwoFactorSessionGrant(
      USER,
      SECRET,
      { enabledAtMs: now, tokenVersion: 1 },
      now,
    );
    expect(
      parseCaptainTwoFactorSessionGrant(grant, "other", SECRET, now),
    ).toBeNull();
    expect(
      parseCaptainTwoFactorSessionGrant(grant, USER, "nope", now),
    ).toBeNull();
    expect(
      parseCaptainTwoFactorSessionGrant(grant, USER, SECRET, now + 11 * 60_000),
    ).toBeNull();
  });

  it("does not accept a staff-shaped payload", () => {
    expect(
      parseCaptainTwoFactorSessionGrant("not-a-grant", USER, SECRET),
    ).toBeNull();
  });
});
