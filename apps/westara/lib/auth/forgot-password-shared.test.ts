import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { safeAuthCallbackPath } from "@/lib/auth/auth-callback-shared";

import {
  EMAIL_LINK_SENT_REDIRECT,
  FORGOT_PASSWORD_RESEND_COOLDOWN_SEC,
  isSilentEmailSignInError,
  maskAuthEmail,
  passwordMagicLinkStepUpHref,
  profilePasswordSettingsHref,
  splitMagicSentAroundEmail,
  withForgotPasswordCallback,
} from "@/lib/auth/forgot-password-shared";

describe("forgot-password helpers", () => {
  it("masks the typed address without revealing the local part", () => {
    expect(maskAuthEmail("Mario@Westara.io")).toBe("m•••@westara.io");
    expect(maskAuthEmail("a@b.co")).toBe("a•••@b.co");
    expect(maskAuthEmail("not-an-email")).toBe("•••");
    expect(maskAuthEmail("")).toBe("•••");
  });

  it("puts the forgot-password flag on the callback and keeps it through 2FA", () => {
    expect(withForgotPasswordCallback("/bridge")).toBe(
      "/bridge?forgotPassword=1",
    );
    expect(withForgotPasswordCallback("/ledger?tab=2")).toBe(
      "/ledger?tab=2&forgotPassword=1",
    );
    // Login is not a callback target. The flag still lands on the fallback.
    expect(withForgotPasswordCallback("/login")).toBe(
      "/bridge?forgotPassword=1",
    );
    const flagged = withForgotPasswordCallback("/settings/profile");
    expect(safeAuthCallbackPath(flagged)).toBe(
      "/settings/profile?forgotPassword=1",
    );
  });

  it("treats closed-registration denials as the same screen as a sent link", () => {
    expect(isSilentEmailSignInError("OAUTH_REGISTRATION_CLOSED")).toBe(true);
    expect(isSilentEmailSignInError("OAUTH_INVITE_EMAIL_MISMATCH")).toBe(true);
    expect(isSilentEmailSignInError("RATE_LIMITED")).toBe(false);
    expect(isSilentEmailSignInError("TURNSTILE_FAILED")).toBe(false);
    expect(EMAIL_LINK_SENT_REDIRECT).toBe("/login?verify=1");
  });

  it("waits 60 seconds before another send and opens the security password sheet", () => {
    expect(FORGOT_PASSWORD_RESEND_COOLDOWN_SEC).toBe(60);
    expect(profilePasswordSettingsHref()).toBe("/settings/security?password=1");
    expect(passwordMagicLinkStepUpHref("Ada@Westara.io")).toBe(
      "/login?magic=1&callbackUrl=%2Fsettings%2Fsecurity%3Fpassword%3D1&email=Ada%40Westara.io",
    );
  });

  it("lifts the masked address out of every locale without rewriting the sentence", () => {
    const mask = maskAuthEmail("a.captain@example.com");
    const dir = resolve("lib/i18n/namespace-snippets");
    const files = readdirSync(dir).filter((name) =>
      /^auth-marketing-[a-z]{2}\.json$/.test(name),
    );
    expect(files).toHaveLength(11);

    for (const file of files) {
      const json = JSON.parse(readFileSync(resolve(dir, file), "utf8")) as {
        auth: { login: { forgotSent: string; forgotSentGeneric: string } };
      };
      const template = json.auth.login.forgotSent;
      expect(template).toContain("{maskedEmail}");
      const sent = template.replace("{maskedEmail}", mask);
      const parts = splitMagicSentAroundEmail(sent, mask);
      expect(parts.email).toBe(mask);
      expect(parts.before.length).toBeGreaterThan(0);
      expect(sent.startsWith(parts.before)).toBe(true);
      expect(sent.endsWith(parts.after)).toBe(true);
      expect(parts.before.includes(mask)).toBe(false);
      expect(parts.after.includes(mask)).toBe(false);

      const generic = splitMagicSentAroundEmail(
        json.auth.login.forgotSentGeneric,
        null,
      );
      expect(generic.email).toBeNull();
      expect(generic.before).toBe(json.auth.login.forgotSentGeneric);
    }

    const german = splitMagicSentAroundEmail(
      "Wir haben dir einen Link an a•••@example.com geschickt. Danach.",
      "a•••@example.com",
    );
    expect(german).toEqual({
      before: "Wir haben dir einen Link an",
      email: "a•••@example.com",
      punct: "",
      after: "geschickt. Danach.",
    });

    const english = splitMagicSentAroundEmail(
      "We sent a link to a•••@example.com. One click signs you in.",
      "a•••@example.com",
    );
    expect(english.punct).toBe(".");
    expect(english.after).toBe("One click signs you in.");
  });
});
