import { describe, expect, it } from "vitest";

import {
  emailLinkPurpose,
  emailLinkRequestFromParams,
  emailLinkRetryLocation,
  isPrefetchRequest,
  parseEmailLinkSignup,
  serializeEmailLinkSignup,
} from "@/lib/auth/email-link-handoff-shared";
import { withForgotPasswordCallback } from "@/lib/auth/forgot-password-shared";
import {
  buildMagicLinkCallbackUrl,
  buildMagicLinkConfirmUrl,
} from "@/lib/auth/magic-link";

const ORIGIN = "https://app.example.com";
const TOKEN = "a".repeat(64);
const INVITE = `/invite?token=${"b".repeat(64)}`;

function nextAuthLink(callbackUrl: string): string {
  return `${ORIGIN}/api/auth/callback/email?${new URLSearchParams({
    callbackUrl,
    token: TOKEN,
    email: "mia@example.com",
  })}`;
}

describe("sign-up facts in the emailed link", () => {
  it("survives form, mail, confirm page and callback unchanged", () => {
    const signup = serializeEmailLinkSignup({
      attribution: { plan: "saas_pro", source: "pricing" },
      invitationCode: "ABCD2345",
    });
    const confirm = new URL(
      buildMagicLinkConfirmUrl(nextAuthLink(`${ORIGIN}${INVITE}`), {
        locale: "it",
        newAccount: true,
        signup,
      }),
    );
    expect(confirm.pathname).toBe("/auth/confirm");
    expect(confirm.searchParams.get("locale")).toBe("it");
    expect(confirm.searchParams.get("new")).toBe("1");

    const callback = new URL(
      buildMagicLinkCallbackUrl(ORIGIN, {
        token: confirm.searchParams.get("token") ?? "",
        email: confirm.searchParams.get("email") ?? "",
        callbackUrl: confirm.searchParams.get("callbackUrl") ?? "",
        signup: confirm.searchParams.get("signup") ?? "",
      }),
    );
    expect(callback.pathname).toBe("/api/auth/callback/email");
    const request = emailLinkRequestFromParams(callback.searchParams);
    expect(request.callbackPath).toBe(INVITE);
    expect(request.signup).toEqual(parseEmailLinkSignup(signup));
    expect(request.signup?.attribution).toMatchObject({ source: "pricing" });
  });

  it("is empty when there is nothing to carry", () => {
    expect(serializeEmailLinkSignup({})).toBe("");
    for (const raw of [null, undefined, "", "  ", "nonsense=1"]) {
      expect(parseEmailLinkSignup(raw)).toBeNull();
    }
  });

  it("ignores an oversized value instead of storing it", () => {
    expect(parseEmailLinkSignup(`source=${"x".repeat(2_000)}`)).toBeNull();
  });

  it("drops a destination outside the app", () => {
    for (const evil of [
      "https://evil.example/x",
      "//evil.example",
      "javascript:alert(1)",
    ]) {
      const { callbackPath } = emailLinkRequestFromParams(
        new URLSearchParams({ callbackUrl: evil }),
      );
      expect(callbackPath).not.toContain("evil.example");
      expect(callbackPath).not.toContain("javascript");
    }
  });
});

describe("emailLinkPurpose", () => {
  const plain = nextAuthLink(`${ORIGIN}/bridge`);
  const forgot = nextAuthLink(
    `${ORIGIN}${withForgotPasswordCallback("/bridge")}`,
  );

  it("writes the right letter", () => {
    expect(emailLinkPurpose({ accountExists: false, linkUrl: plain })).toBe(
      "sign-up",
    );
    expect(emailLinkPurpose({ accountExists: true, linkUrl: plain })).toBe(
      "sign-in",
    );
    expect(emailLinkPurpose({ accountExists: true, linkUrl: forgot })).toBe(
      "set-password",
    );
  });

  it("falls back to the plain letter when the lookup failed", () => {
    expect(emailLinkPurpose({ accountExists: null, linkUrl: plain })).toBe(
      "sign-in",
    );
    expect(emailLinkPurpose({ accountExists: null, linkUrl: "broken" })).toBe(
      "sign-in",
    );
  });

  it("does not offer a new password to an address without an account", () => {
    expect(emailLinkPurpose({ accountExists: false, linkUrl: forgot })).toBe(
      "sign-up",
    );
  });
});

describe("emailLinkRetryLocation", () => {
  const link = new URLSearchParams({
    token: TOKEN,
    email: "Mia@Example.com",
    callbackUrl: `${ORIGIN}${INVITE}`,
  });

  // `/api/auth/error` is what NextAuth really answers.
  it.each(["/api/auth/error", "/login"])(
    "keeps the address and the invite for the next link (%s)",
    (path) => {
      const next = new URL(
        emailLinkRetryLocation(
          `${ORIGIN}${path}?error=Verification`,
          link,
          ORIGIN,
        ),
      );
      expect(next.pathname).toBe("/login");
      expect(next.searchParams.get("error")).toBe("Verification");
      expect(next.searchParams.get("email")).toBe("mia@example.com");
      expect(next.searchParams.get("callbackUrl")).toBe(INVITE);
      expect(next.toString()).not.toContain(TOKEN);
    },
  );

  it("leaves every other answer alone", () => {
    for (const location of [
      `${ORIGIN}/bridge`,
      `${ORIGIN}/login?error=REGISTRATION_DISABLED`,
      `${ORIGIN}/auth/error?error=Verification`,
    ]) {
      expect(emailLinkRetryLocation(location, link, ORIGIN)).toBe(location);
    }
  });
});

describe("isPrefetchRequest", () => {
  it("knows a browser that loads ahead", () => {
    for (const [name, value] of [
      ["Sec-Purpose", "prefetch;prerender"],
      ["Purpose", "prefetch"],
      ["X-Moz", "prefetch"],
    ] as const) {
      expect(isPrefetchRequest(new Headers([[name, value]]))).toBe(true);
    }
    expect(isPrefetchRequest(new Headers())).toBe(false);
  });
});
