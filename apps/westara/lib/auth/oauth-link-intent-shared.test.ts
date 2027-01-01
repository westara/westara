import { describe, expect, it } from "vitest";

import {
  oauthLinkIntentMatches,
  parseOauthLinkIntent,
  signOauthLinkIntent,
} from "./oauth-link-intent-shared";

const secret = "test-secret";

describe("oauth-link-intent-shared", () => {
  it("matches a fresh token for the same user", () => {
    const value = signOauthLinkIntent({
      userId: "user-1",
      tokenVersion: 3,
      provider: "google",
      secret,
      issuedAtSec: 1_700_000_000,
    });
    expect(
      oauthLinkIntentMatches({
        value,
        userId: "user-1",
        secret,
        maxAgeSec: 600,
        nowSec: 1_700_000_010,
      }),
    ).toBe(true);
  });

  it("rejects another user, expiry, and a stripped value", () => {
    const value = signOauthLinkIntent({
      userId: "user-1",
      tokenVersion: 3,
      provider: "google",
      secret,
      issuedAtSec: 1_700_000_000,
    });
    expect(
      oauthLinkIntentMatches({
        value,
        userId: "user-2",
        secret,
        maxAgeSec: 600,
        nowSec: 1_700_000_010,
      }),
    ).toBe(false);
    expect(
      oauthLinkIntentMatches({
        value,
        userId: "user-1",
        secret,
        maxAgeSec: 600,
        nowSec: 1_700_000_700,
      }),
    ).toBe(false);
    expect(
      oauthLinkIntentMatches({
        value: "1",
        userId: "user-1",
        secret,
        maxAgeSec: 600,
        nowSec: 1_700_000_010,
      }),
    ).toBe(false);
  });

  it("parseOauthLinkIntent returns userId without a session", () => {
    const value = signOauthLinkIntent({
      userId: "user-1",
      tokenVersion: 3,
      provider: "google",
      secret,
      issuedAtSec: 1_700_000_000,
    });
    expect(
      parseOauthLinkIntent({
        value,
        secret,
        maxAgeSec: 600,
        nowSec: 1_700_000_010,
      }),
    ).toEqual({ userId: "user-1", tokenVersion: 3, provider: "google" });
  });

  it("rejects a tampered mac", () => {
    const value = signOauthLinkIntent({
      userId: "user-1",
      tokenVersion: 3,
      provider: "google",
      secret,
      issuedAtSec: 1_700_000_000,
    });
    const tampered = `${value.slice(0, -2)}aa`;
    expect(
      parseOauthLinkIntent({
        value: tampered,
        secret,
        maxAgeSec: 600,
        nowSec: 1_700_000_010,
      }),
    ).toBeNull();
  });
});
