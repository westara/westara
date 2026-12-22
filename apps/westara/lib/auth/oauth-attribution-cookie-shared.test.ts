import { describe, expect, it } from "vitest";

import {
  oauthAttributionCookieWriteOptions,
  parseOauthAttributionCookieValue,
  serializeOauthAttributionCookieValue,
} from "./oauth-attribution-cookie-shared";

describe("oauth attribution cookie", () => {
  it("round-trips sanitized payload fields only", () => {
    const encoded = serializeOauthAttributionCookieValue({
      plan: "solo",
      source: "campaign",
      ref: "alice",
      junk: "<script>",
    });
    expect(encoded).toBeTruthy();
    const parsed = parseOauthAttributionCookieValue(encoded);
    expect(parsed).toMatchObject({
      plan: "solo",
      source: "campaign",
      ref: "alice",
    });
    expect(parsed).not.toHaveProperty("junk");
  });

  it("does not store a referral code in the attribution cookie", () => {
    const encoded = serializeOauthAttributionCookieValue({
      ref: "k7m2qx",
      utm_source: "ad",
    });
    const parsed = parseOauthAttributionCookieValue(encoded);
    expect(parsed).toMatchObject({ utm_source: "ad" });
    expect(parsed).not.toHaveProperty("ref");
  });

  it("returns null for empty attribution", () => {
    expect(serializeOauthAttributionCookieValue({})).toBeNull();
    expect(parseOauthAttributionCookieValue("")).toBeNull();
    expect(parseOauthAttributionCookieValue("not-json")).toBeNull();
  });

  it("uses SameSite=None on HTTPS so Apple form_post keeps attribution", () => {
    expect(oauthAttributionCookieWriteOptions(true)).toMatchObject({
      sameSite: "none",
      secure: true,
    });
    expect(oauthAttributionCookieWriteOptions(false)).toMatchObject({
      sameSite: "lax",
      secure: false,
    });
  });
});
