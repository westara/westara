import { describe, expect, it } from "vitest";

import {
  isAppleRelayEmail,
  oauthUnlinkAllowed,
} from "./oauth-unlink-policy-shared";

describe("isAppleRelayEmail", () => {
  it("detects Hide My Email mailboxes", () => {
    expect(isAppleRelayEmail("abc@privaterelay.appleid.com")).toBe(true);
    expect(isAppleRelayEmail("person@example.com")).toBe(false);
  });
});

describe("oauthUnlinkAllowed", () => {
  it("allows unlink when a password remains", () => {
    expect(
      oauthUnlinkAllowed({
        provider: "google",
        linkedProviders: ["google"],
        hasPasswordHash: true,
        emailVerified: false,
        email: "a@b.com",
      }),
    ).toEqual({ ok: true });
  });

  it("allows unlink when another IdP remains", () => {
    expect(
      oauthUnlinkAllowed({
        provider: "google",
        linkedProviders: ["google", "apple"],
        hasPasswordHash: false,
        emailVerified: false,
        email: "a@b.com",
      }),
    ).toEqual({ ok: true });
  });

  it("allows unlink when a verified non-relay email can receive a magic link", () => {
    expect(
      oauthUnlinkAllowed({
        provider: "google",
        linkedProviders: ["google"],
        hasPasswordHash: false,
        emailVerified: true,
        email: "captain@example.com",
      }),
    ).toEqual({ ok: true });
  });

  it("refuses unlink of the last factor (Apple relay, no password)", () => {
    expect(
      oauthUnlinkAllowed({
        provider: "apple",
        linkedProviders: ["apple"],
        hasPasswordHash: false,
        emailVerified: true,
        email: "xyz@privaterelay.appleid.com",
      }),
    ).toEqual({ ok: false, code: "LAST_SIGN_IN_FACTOR" });
  });
});
