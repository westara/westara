import { describe, expect, it } from "vitest";

import { buildPasskeyEmail } from "@/lib/auth/passkey-email-shared";
import { passkeyRelyingParty } from "@/lib/auth/passkey-relying-party";
import {
  isRecentSignIn,
  isReturningSignIn,
  mayOfferPasskey,
  passkeyName,
} from "@/lib/auth/passkey-shared";
import { APP_REQUEST_LOCALES } from "@/lib/i18n/app-request-locale-shared";

const NOW = Date.parse("2026-12-27T12:00:00Z");
const MIN = 60_000;

describe("passkeyRelyingParty", () => {
  it("takes the host from the configured address", () => {
    expect(
      passkeyRelyingParty({ NEXTAUTH_URL: "https://app.westara.io" }),
    ).toEqual({
      id: "app.westara.io",
      origin: "https://app.westara.io",
      name: "Westara",
    });
    expect(
      passkeyRelyingParty({ AUTH_URL: "http://localhost:3003/" }),
    ).toMatchObject({ id: "localhost", origin: "http://localhost:3003" });
  });

  it("has none where a browser would refuse", () => {
    for (const NEXTAUTH_URL of [
      undefined,
      "",
      "not a url",
      "http://app.westara.io",
      "https://192.168.1.20",
      "https://[::1]:3003",
      "ftp://app.westara.io",
    ]) {
      expect(passkeyRelyingParty({ NEXTAUTH_URL })).toBeNull();
    }
  });
});

describe("isRecentSignIn", () => {
  it("takes up to 15 minutes, and never a missing or future time", () => {
    expect(isRecentSignIn(NOW - 15 * MIN, NOW)).toBe(true);
    expect(isRecentSignIn(NOW - 15 * MIN - 1, NOW)).toBe(false);
    for (const time of [undefined, null, Number.NaN, NOW + 1]) {
      expect(isRecentSignIn(time, NOW)).toBe(false);
    }
  });
});

describe("mayOfferPasskey", () => {
  const offer = {
    signInProvider: "email",
    signInAtMs: NOW - MIN,
    onboardingCompletedAt: new Date(NOW - 60 * MIN).toISOString(),
    nowMs: NOW,
  };

  it("is possible after an emailed sign-in only", () => {
    expect(mayOfferPasskey(offer)).toBe(true);
    for (const signInProvider of ["credentials", "google", "passkey", null]) {
      expect(mayOfferPasskey({ ...offer, signInProvider })).toBe(false);
    }
  });

  it("never comes up before onboarding is done", () => {
    for (const onboardingCompletedAt of [null, undefined, "", "soon"]) {
      expect(mayOfferPasskey({ ...offer, onboardingCompletedAt })).toBe(false);
    }
  });

  it("ends when adding one would need a fresh sign-in", () => {
    expect(mayOfferPasskey({ ...offer, signInAtMs: NOW - 16 * MIN })).toBe(
      false,
    );
  });
});

describe("isReturningSignIn", () => {
  const at = (ms: number) => new Date(ms).toISOString();

  it("knows the first visit from the next one", () => {
    expect(isReturningSignIn(NOW, at(NOW - MIN))).toBe(true);
    expect(isReturningSignIn(NOW - MIN, at(NOW))).toBe(false);
    expect(isReturningSignIn(NOW, at(NOW))).toBe(false);
    expect(isReturningSignIn(null, at(NOW))).toBe(false);
    expect(isReturningSignIn(NOW, null)).toBe(false);
  });
});

describe("passkeyName", () => {
  it("keeps what was typed, else names the device", () => {
    expect(passkeyName("  My \n phone ", null)).toBe("My phone");
    expect(passkeyName("x".repeat(90), null)).toHaveLength(60);
    expect(passkeyName("  ", null).length).toBeGreaterThan(0);
  });
});

describe("passkey emails", () => {
  it("say what happened in every language, and escape the name", () => {
    const subjects = new Set<string>();
    for (const locale of APP_REQUEST_LOCALES) {
      for (const kind of ["added", "removed"] as const) {
        const mail = buildPasskeyEmail({
          kind,
          locale,
          passkeyName: "<img src=x>",
          timeLabel: "27 Dec 2026, 12:00",
          securityUrl: "https://app.example.com/settings/security#passkeys",
          assetOrigin: "https://app.example.com",
          greetingName: "Mia",
        });
        subjects.add(`${locale}:${mail.subject}`);
        expect(mail.html).not.toContain("<img src=x>");
        expect(mail.html).toContain("&lt;img src=x&gt;");
        expect(mail.html).toContain("/settings/security#passkeys");
      }
    }
    expect(subjects.size).toBe(APP_REQUEST_LOCALES.length * 2);
  });
});
