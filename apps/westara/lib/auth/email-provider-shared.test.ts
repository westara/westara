import { describe, expect, it } from "vitest";

import {
  collectSaaSEmailDeliveryEnvIssues,
  fallbackFromIfSendHostUnverified,
  isResendSandboxFromAddress,
  isValidResendApiKey,
  normalizeEmailBcc,
  resolveEmailFromAddress,
  resolveEmailReplyTo,
  resolvePublicEmailAssetOrigin,
  shouldBypassOutboundEmailForE2e,
  usesApexHumanMailFrom,
  WESTARA_SUPPORT_FROM,
  WESTARA_TRANSACTIONAL_FROM_UNVERIFIED_FALLBACK,
  WESTARA_TRANSACTIONAL_REPLY_TO,
  WESTARA_TRANSACTIONAL_SEND_HOST_FROM,
} from "@/lib/auth/email-provider-shared";

describe("isValidResendApiKey", () => {
  it("accepts re_ prefixed keys", () => {
    expect(isValidResendApiKey("re_live_abc")).toBe(true);
  });

  it("rejects missing or malformed keys", () => {
    expect(isValidResendApiKey(undefined)).toBe(false);
    expect(isValidResendApiKey("")).toBe(false);
    expect(isValidResendApiKey("sk_test_abc")).toBe(false);
  });
});

describe("isResendSandboxFromAddress", () => {
  it("detects resend.dev sandbox sender", () => {
    expect(isResendSandboxFromAddress("Westara <onboarding@resend.dev>")).toBe(
      true,
    );
  });

  it("accepts verified custom domains", () => {
    expect(
      isResendSandboxFromAddress("Westara <onboarding@mail.example.org>"),
    ).toBe(false);
  });

  it("treats unset from as sandbox default", () => {
    expect(isResendSandboxFromAddress(undefined)).toBe(true);
  });
});

describe("resolveEmailFromAddress", () => {
  it("falls back to sandbox sender when unset", () => {
    expect(resolveEmailFromAddress(undefined)).toContain(
      "onboarding@resend.dev",
    );
  });
});

describe("resolveEmailReplyTo", () => {
  it("defaults to support@westara.io", () => {
    expect(resolveEmailReplyTo("")).toBe(WESTARA_TRANSACTIONAL_REPLY_TO);
    expect(resolveEmailReplyTo(undefined)).toBe("support@westara.io");
  });

  it("keeps an explicit override", () => {
    expect(resolveEmailReplyTo("hello@westara.io")).toBe("hello@westara.io");
  });
});

describe("resolvePublicEmailAssetOrigin", () => {
  it("skips localhost and uses the public app origin", () => {
    expect(
      resolvePublicEmailAssetOrigin({
        nextAuthUrl: "http://localhost:3003",
        authUrl: "https://app.westara.io",
      }),
    ).toBe("https://app.westara.io");
  });
});

describe("WESTARA_SUPPORT_FROM", () => {
  it("uses the verified apex From", () => {
    expect(usesApexHumanMailFrom(WESTARA_SUPPORT_FROM)).toBe(true);
    expect(WESTARA_SUPPORT_FROM.toLowerCase()).toContain("@westara.io");
    expect(WESTARA_SUPPORT_FROM.toLowerCase()).not.toContain(
      "@send.westara.io",
    );
  });
});

describe("normalizeEmailBcc", () => {
  it("drops Bcc that matches To", () => {
    expect(
      normalizeEmailBcc("support@westara.io", "support@westara.io"),
    ).toBeUndefined();
  });

  it("keeps a distinct Bcc", () => {
    expect(normalizeEmailBcc("support@westara.io", "erika@example.net")).toBe(
      "support@westara.io",
    );
  });
});

describe("fallbackFromIfSendHostUnverified", () => {
  it("retries apex From when send.westara.io is not verified", () => {
    expect(
      fallbackFromIfSendHostUnverified(
        WESTARA_TRANSACTIONAL_SEND_HOST_FROM,
        "The send.westara.io domain is not verified. Please, add and verify your domain on https://resend.com/domains",
      ),
    ).toBe(WESTARA_TRANSACTIONAL_FROM_UNVERIFIED_FALLBACK);
  });

  it("does not fallback for other Resend errors", () => {
    expect(
      fallbackFromIfSendHostUnverified(
        WESTARA_TRANSACTIONAL_SEND_HOST_FROM,
        "Too many requests",
      ),
    ).toBeNull();
  });

  it("does not fallback when From is already the apex", () => {
    expect(
      fallbackFromIfSendHostUnverified(
        WESTARA_TRANSACTIONAL_FROM_UNVERIFIED_FALLBACK,
        "The westara.io domain is not verified",
      ),
    ).toBeNull();
  });
});

describe("usesApexHumanMailFrom", () => {
  it("flags apex Zoho From", () => {
    expect(usesApexHumanMailFrom("Westara <noreply@westara.io>")).toBe(true);
  });

  it("treats the bounce host as not the apex From", () => {
    expect(usesApexHumanMailFrom(WESTARA_TRANSACTIONAL_SEND_HOST_FROM)).toBe(
      false,
    );
  });

  it("does not treat mail.westara.io as the apex", () => {
    expect(usesApexHumanMailFrom("Westara <noreply@mail.westara.io>")).toBe(
      false,
    );
  });
});

describe("collectSaaSEmailDeliveryEnvIssues", () => {
  it("errors when Resend key is missing", () => {
    const { errors, warnings } = collectSaaSEmailDeliveryEnvIssues({
      resendApiKey: "",
      emailFrom: "Westara <onboarding@mail.example.org>",
    });
    expect(errors).toHaveLength(1);
    expect(warnings).toHaveLength(0);
  });

  it("warns on sandbox sender with valid key", () => {
    const { errors, warnings } = collectSaaSEmailDeliveryEnvIssues({
      resendApiKey: "re_test_key",
      emailFrom: "Westara <onboarding@resend.dev>",
    });
    expect(errors).toHaveLength(0);
    expect(warnings.some((w) => w.includes("sandbox"))).toBe(true);
  });

  it("is clean for verified domain sender", () => {
    const { errors, warnings } = collectSaaSEmailDeliveryEnvIssues({
      resendApiKey: "re_test_key",
      emailFrom: "Westara <onboarding@mail.example.org>",
    });
    expect(errors).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  it("is clean for the verified westara.io From", () => {
    const { errors, warnings } = collectSaaSEmailDeliveryEnvIssues({
      resendApiKey: "re_test_key",
      emailFrom: "Westara <notifications@westara.io>",
    });
    expect(errors).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  it("is clean for the target mail.westara.io From", () => {
    const { errors, warnings } = collectSaaSEmailDeliveryEnvIssues({
      resendApiKey: "re_test_key",
      emailFrom: "Westara <notifications@mail.westara.io>",
    });
    expect(errors).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  it("warns when From uses a no-reply local-part", () => {
    const { warnings } = collectSaaSEmailDeliveryEnvIssues({
      resendApiKey: "re_test_key",
      emailFrom: "Westara <noreply@mail.westara.io>",
    });
    expect(warnings.some((w) => w.includes("no-reply"))).toBe(true);
  });

  it("warns when From uses the bounce host send.westara.io", () => {
    const { warnings } = collectSaaSEmailDeliveryEnvIssues({
      resendApiKey: "re_test_key",
      emailFrom: WESTARA_TRANSACTIONAL_SEND_HOST_FROM,
    });
    expect(warnings.some((w) => w.includes("MAIL FROM"))).toBe(true);
  });
});

describe("shouldBypassOutboundEmailForE2e", () => {
  it("is false when E2E harness flag is unset", () => {
    expect(
      shouldBypassOutboundEmailForE2e("e2e@example.com", {
        E2E_SKIP_RATE_LIMITS: undefined,
      }),
    ).toBe(false);
  });

  it("bypasses reserved example.com recipients under E2E flag", () => {
    expect(
      shouldBypassOutboundEmailForE2e("e2e-saas-1@example.com", {
        E2E_SKIP_RATE_LIMITS: "true",
      }),
    ).toBe(true);
  });

  it("does not bypass real domains even under E2E flag", () => {
    expect(
      shouldBypassOutboundEmailForE2e("captain@westara.io", {
        E2E_SKIP_RATE_LIMITS: "true",
      }),
    ).toBe(false);
  });
});
