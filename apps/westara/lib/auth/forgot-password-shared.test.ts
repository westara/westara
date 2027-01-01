import { describe, expect, it } from "vitest";
import { safeAuthCallbackPath } from "@/lib/auth/auth-callback-shared";

import {
  EMAIL_LINK_SENT_REDIRECT,
  FORGOT_PASSWORD_RESEND_COOLDOWN_SEC,
  isSetPasswordCallback,
  isSilentEmailSignInError,
  passwordMagicLinkStepUpHref,
  profilePasswordSettingsHref,
  withForgotPasswordCallback,
} from "@/lib/auth/forgot-password-shared";

describe("forgot-password helpers", () => {
  it("puts the forgot-password flag on the callback and keeps it through 2FA", () => {
    expect(withForgotPasswordCallback("/ledger?tab=2")).toBe(
      "/ledger?tab=2&forgotPassword=1",
    );
    const flagged = withForgotPasswordCallback("/settings/profile");
    expect(safeAuthCallbackPath(flagged)).toBe(
      "/settings/profile?forgotPassword=1",
    );
  });

  it("opens the password sheet when no other page was asked for", () => {
    const sheet = "/settings/security?password=1&forgotPassword=1";
    // Login is not a callback target, so it counts as no page at all.
    for (const path of ["/bridge", "/login", "", null, "//evil.example"]) {
      expect(withForgotPasswordCallback(path)).toBe(sheet);
    }
    expect(safeAuthCallbackPath(sheet)).toBe(sheet);
    expect(isSetPasswordCallback(sheet)).toBe(true);
    expect(withForgotPasswordCallback("/join?token=abc")).toBe(
      "/join?token=abc&forgotPassword=1",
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

  it("knows a callback that asks for a new password", () => {
    expect(isSetPasswordCallback(withForgotPasswordCallback("/bridge"))).toBe(
      true,
    );
    for (const path of [
      "/bridge",
      "",
      "https://evil.example/?forgotPassword=1",
    ])
      expect(isSetPasswordCallback(path)).toBe(false);
  });
});
