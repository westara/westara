import { describe, expect, it } from "vitest";

import {
  householdInviteAllowsClosedRegistration,
  householdInviteCallbackPath,
  householdInviteLoginHref,
  householdInviteRegisterDecision,
  householdInviteSignUpHref,
  householdInviteTokenFromCallback,
  isHouseholdInviteJoinCallback,
  isHouseholdInviteToken,
  parseHouseholdInviteToken,
} from "@/lib/household/household-invite-auth-shared";

const TOKEN = "a".repeat(64);

describe("household invite token", () => {
  it("accepts 64-hex invite tokens only", () => {
    expect(isHouseholdInviteToken(TOKEN)).toBe(true);
    expect(parseHouseholdInviteToken(` ${TOKEN} `)).toBe(TOKEN);
    expect(isHouseholdInviteToken("abc")).toBe(false);
    expect(parseHouseholdInviteToken("abc")).toBe("");
  });

  it("reads the token from an invite callback path", () => {
    expect(householdInviteTokenFromCallback(`/invite?token=${TOKEN}`)).toBe(
      TOKEN,
    );
    expect(isHouseholdInviteJoinCallback(`/invite?token=${TOKEN}`)).toBe(true);
    expect(householdInviteTokenFromCallback("/login")).toBe("");
    expect(householdInviteTokenFromCallback("/invite?token=nope")).toBe("");
  });
});

describe("household invite auth hrefs", () => {
  it("builds login with prefilled email and invite callback", () => {
    expect(
      householdInviteLoginHref({
        token: TOKEN,
        email: "  Max@Beispiel-Steine.de ",
      }),
    ).toBe(
      `/login?email=max%40beispiel-steine.de&callbackUrl=${encodeURIComponent(householdInviteCallbackPath(TOKEN))}`,
    );
  });

  it("locks sign-up to the invited email and invite token", () => {
    const href = householdInviteSignUpHref({
      token: TOKEN,
      email: "max@beispiel-steine.de",
    });
    expect(href.startsWith("/sign-up?")).toBe(true);
    expect(href).toContain("email=max%40beispiel-steine.de");
    expect(href).toContain(`inviteToken=${TOKEN}`);
    expect(href).toContain(
      `callbackUrl=${encodeURIComponent(householdInviteCallbackPath(TOKEN))}`,
    );
  });
});

describe("householdInviteAllowsClosedRegistration", () => {
  it("allows the invited email on a live preview", () => {
    expect(
      householdInviteAllowsClosedRegistration({
        preview: { email: "Max@Beispiel.de", expired: false },
        email: "max@beispiel.de",
      }),
    ).toBe(true);
  });

  it("rejects expired, missing, or mismatched invites", () => {
    expect(
      householdInviteAllowsClosedRegistration({
        preview: { email: "max@beispiel.de", expired: true },
        email: "max@beispiel.de",
      }),
    ).toBe(false);
    expect(
      householdInviteAllowsClosedRegistration({
        preview: { email: "max@beispiel.de", expired: false },
        email: "other@beispiel.de",
      }),
    ).toBe(false);
    expect(
      householdInviteAllowsClosedRegistration({
        preview: null,
        email: "max@beispiel.de",
      }),
    ).toBe(false);
  });
});

describe("householdInviteRegisterDecision", () => {
  const live = { email: "max@beispiel.de", expired: false };

  it("allows a matching live invite when registration is closed", () => {
    expect(
      householdInviteRegisterDecision({
        registrationEnabled: false,
        preview: live,
        email: "max@beispiel.de",
      }),
    ).toEqual({ kind: "allow" });
  });

  it("forbids closed registration without a live matching invite", () => {
    expect(
      householdInviteRegisterDecision({
        registrationEnabled: false,
        preview: null,
        email: "max@beispiel.de",
      }).kind,
    ).toBe("forbidden");
    expect(
      householdInviteRegisterDecision({
        registrationEnabled: false,
        preview: { ...live, expired: true },
        email: "max@beispiel.de",
      }).kind,
    ).toBe("forbidden");
    expect(
      householdInviteRegisterDecision({
        registrationEnabled: false,
        preview: live,
        email: "other@beispiel.de",
      }).kind,
    ).toBe("forbidden");
  });

  it("rejects a live invite email mismatch when registration is open", () => {
    expect(
      householdInviteRegisterDecision({
        registrationEnabled: true,
        preview: live,
        email: "other@beispiel.de",
      }),
    ).toEqual({ kind: "mismatch" });
  });

  it("allows open registration when the invite is missing or expired", () => {
    expect(
      householdInviteRegisterDecision({
        registrationEnabled: true,
        preview: null,
        email: "anyone@beispiel.de",
      }),
    ).toEqual({ kind: "allow" });
    expect(
      householdInviteRegisterDecision({
        registrationEnabled: true,
        preview: { ...live, expired: true },
        email: "anyone@beispiel.de",
      }),
    ).toEqual({ kind: "allow" });
  });
});
