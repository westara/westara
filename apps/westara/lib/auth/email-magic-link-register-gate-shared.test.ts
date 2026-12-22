import { describe, expect, it } from "vitest";

import { emailMagicLinkRegisterGate } from "./email-magic-link-register-gate-shared";

const live = { email: "invited@example.com", expired: false };

describe("emailMagicLinkRegisterGate", () => {
  it("allows existing users when registration is closed", () => {
    expect(
      emailMagicLinkRegisterGate({
        existingUser: true,
        registrationEnabled: false,
        preview: null,
        email: "old@example.com",
      }),
    ).toEqual({ ok: true });
  });

  it("forbids new users when registration is closed without a live invite", () => {
    expect(
      emailMagicLinkRegisterGate({
        existingUser: false,
        registrationEnabled: false,
        preview: null,
        email: "new@example.com",
      }),
    ).toEqual({ ok: false, code: "OAUTH_REGISTRATION_CLOSED" });
  });

  it("allows a new user on a live matching invite when closed", () => {
    expect(
      emailMagicLinkRegisterGate({
        existingUser: false,
        registrationEnabled: false,
        preview: live,
        email: "invited@example.com",
      }),
    ).toEqual({ ok: true });
  });

  it("rejects invite email mismatch when registration is open", () => {
    expect(
      emailMagicLinkRegisterGate({
        existingUser: false,
        registrationEnabled: true,
        preview: live,
        email: "other@example.com",
      }),
    ).toEqual({ ok: false, code: "OAUTH_INVITE_EMAIL_MISMATCH" });
  });

  it("allows open registration without an invite", () => {
    expect(
      emailMagicLinkRegisterGate({
        existingUser: false,
        registrationEnabled: true,
        preview: null,
        email: "anyone@example.com",
      }),
    ).toEqual({ ok: true });
  });
});
