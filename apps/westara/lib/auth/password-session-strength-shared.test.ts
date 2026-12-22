import { describe, expect, it } from "vitest";

import {
  MAGIC_LINK_PASSWORD_REPLACE_MAX_AGE_MS,
  passwordSheetAuthFromSession,
  sessionAllowsPasswordReplaceWithoutCurrent,
  sessionSignInClaimsFromToken,
  signInClaimsFromAccount,
} from "@/lib/auth/password-session-strength-shared";

const NOW = 1_700_000_000_000;

describe("sessionAllowsPasswordReplaceWithoutCurrent", () => {
  it("allows a fresh magic-link session", () => {
    expect(
      sessionAllowsPasswordReplaceWithoutCurrent({
        provider: "email",
        signInAtMs: NOW - 60_000,
        nowMs: NOW,
      }),
    ).toBe(true);
  });

  it("rejects a password session, OAuth, a stale link, and a missing claim", () => {
    expect(
      sessionAllowsPasswordReplaceWithoutCurrent({
        provider: "credentials",
        signInAtMs: NOW,
        nowMs: NOW,
      }),
    ).toBe(false);
    expect(
      sessionAllowsPasswordReplaceWithoutCurrent({
        provider: "google",
        signInAtMs: NOW,
        nowMs: NOW,
      }),
    ).toBe(false);
    expect(
      sessionAllowsPasswordReplaceWithoutCurrent({
        provider: "email",
        signInAtMs: NOW - MAGIC_LINK_PASSWORD_REPLACE_MAX_AGE_MS - 1,
        nowMs: NOW,
      }),
    ).toBe(false);
    expect(
      sessionAllowsPasswordReplaceWithoutCurrent({
        provider: undefined,
        signInAtMs: NOW,
        nowMs: NOW,
      }),
    ).toBe(false);
    expect(
      sessionAllowsPasswordReplaceWithoutCurrent({
        provider: "email",
        signInAtMs: NOW + 5_000,
        nowMs: NOW,
      }),
    ).toBe(false);
  });
});

describe("passwordSheetAuthFromSession", () => {
  it("snapshots a fresh magic-link session as replace-without-current", () => {
    expect(
      passwordSheetAuthFromSession({
        provider: "email",
        signInAtMs: NOW - 1_000,
        nowMs: NOW,
      }),
    ).toEqual({
      provider: "email",
      signInAt: NOW - 1_000,
      allowReplace: true,
    });
    expect(
      passwordSheetAuthFromSession({
        provider: "credentials",
        signInAtMs: NOW,
        nowMs: NOW,
      }).allowReplace,
    ).toBe(false);
  });
});

describe("sign-in claims", () => {
  it("records the provider from the sign-in account only", () => {
    expect(signInClaimsFromAccount({ provider: "email" }, NOW)).toEqual({
      signInProvider: "email",
      signInAt: NOW,
    });
    expect(signInClaimsFromAccount(null, NOW)).toBeNull();
    expect(signInClaimsFromAccount({ provider: "" }, NOW)).toBeNull();
  });

  it("drops a non-string claim when copying the token onto the session", () => {
    expect(
      sessionSignInClaimsFromToken({
        signInProvider: "email",
        signInAt: NOW,
      }),
    ).toEqual({ signInProvider: "email", signInAt: NOW });
    expect(
      sessionSignInClaimsFromToken({
        signInProvider: 1,
        signInAt: Number.NaN,
      }),
    ).toEqual({ signInProvider: undefined, signInAt: undefined });
  });
});
