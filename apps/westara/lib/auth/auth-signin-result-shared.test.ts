import { describe, expect, it } from "vitest";

import {
  credentialsSignInError,
  emailSignInError,
  overlayAuthFlowErrorOnRedirectUrl,
  shouldRetryCredentialsSignIn,
  shouldRetryEmailSignIn,
} from "./auth-signin-result-shared";

describe("credentialsSignInError", () => {
  it("treats missing result as failure", () => {
    expect(credentialsSignInError(undefined)).toBe("CredentialsSignin");
    expect(credentialsSignInError(null)).toBe("CredentialsSignin");
  });

  it("surfaces explicit error codes", () => {
    expect(
      credentialsSignInError({
        error: "TURNSTILE_FAILED",
        ok: false,
        status: 401,
        url: null,
      }),
    ).toBe("TURNSTILE_FAILED");
  });

  it("treats ok:false without error as CredentialsSignin", () => {
    expect(
      credentialsSignInError({
        error: null,
        ok: false,
        status: 401,
        url: null,
      }),
    ).toBe("CredentialsSignin");
  });

  it("detects silent CSRF bounce (ok true, csrf=true query)", () => {
    expect(
      credentialsSignInError({
        error: null,
        ok: true,
        status: 200,
        url: "http://localhost:3003/api/auth/signin?csrf=true",
      }),
    ).toBe("CSRF");
  });

  it("detects /api/auth/signin path without csrf param as CSRF-class failure", () => {
    expect(
      credentialsSignInError({
        error: null,
        ok: true,
        url: "https://app.westara.io/api/auth/signin",
      }),
    ).toBe("CSRF");
  });

  it("allows successful absolute callback URL", () => {
    expect(
      credentialsSignInError({
        error: null,
        ok: true,
        status: 200,
        url: "https://app.westara.io/bridge",
      }),
    ).toBeNull();
  });

  it("allows relative success URL when origin provided", () => {
    expect(
      credentialsSignInError(
        {
          error: null,
          ok: true,
          url: "/bridge",
        },
        "https://app.westara.io",
      ),
    ).toBeNull();
  });

  it("rejects ok without a redirect URL (no cookie guarantee)", () => {
    expect(
      credentialsSignInError({
        error: null,
        ok: true,
        status: 200,
        url: null,
      }),
    ).toBe("CredentialsSignin");
  });

  it("reads error from redirect URL when present", () => {
    expect(
      credentialsSignInError({
        error: null,
        ok: false,
        url: "http://localhost:3003/api/auth/error?error=EMAIL_NOT_VERIFIED",
      }),
    ).toBe("EMAIL_NOT_VERIFIED");
  });
});

describe("shouldRetryCredentialsSignIn", () => {
  it("retries CSRF only", () => {
    expect(shouldRetryCredentialsSignIn("CSRF")).toBe(true);
    expect(shouldRetryCredentialsSignIn("CredentialsSignin")).toBe(false);
    expect(shouldRetryCredentialsSignIn("TURNSTILE_FAILED")).toBe(false);
    expect(shouldRetryEmailSignIn("CSRF")).toBe(true);
  });
});

describe("emailSignInError", () => {
  it("treats missing result as EmailSignin", () => {
    expect(emailSignInError(undefined)).toBe("EmailSignin");
    expect(emailSignInError(null)).toBe("EmailSignin");
  });

  it("treats verify-request as success", () => {
    expect(
      emailSignInError({
        error: null,
        ok: true,
        url: "http://localhost:3003/api/auth/verify-request?provider=email&type=email",
      }),
    ).toBeNull();
  });

  it("treats custom verify page as success", () => {
    expect(
      emailSignInError({
        error: null,
        ok: true,
        url: "http://localhost:3003/login?verify=1",
      }),
    ).toBeNull();
  });

  it("does not treat a bare /login redirect as sent", () => {
    expect(
      emailSignInError({
        error: null,
        ok: true,
        url: "http://localhost:3003/login",
      }),
    ).toBe("EmailSignin");
  });

  it("detects CSRF bounce", () => {
    expect(
      emailSignInError({
        error: null,
        ok: true,
        url: "http://localhost:3003/api/auth/signin?csrf=true",
      }),
    ).toBe("CSRF");
  });

  it("reads EmailSignin from the error page", () => {
    expect(
      emailSignInError({
        error: null,
        ok: false,
        url: "http://localhost:3003/api/auth/error?error=EmailSignin",
      }),
    ).toBe("EmailSignin");
  });

  it("does not treat the literal undefined error param as a code", () => {
    expect(
      emailSignInError({
        error: "undefined",
        ok: false,
        url: "http://localhost:3003/login?error=undefined",
      }),
    ).toBe("EmailSignin");
  });

  it("surfaces Callback from a failed email callback", () => {
    expect(
      emailSignInError({
        error: null,
        ok: false,
        url: "http://localhost:3003/login?error=Callback",
      }),
    ).toBe("Callback");
  });

  it("treats a 302 Location to verify-request as success", () => {
    expect(
      emailSignInError({
        error: null,
        ok: false,
        status: 302,
        url: "http://localhost:3003/api/auth/verify-request?provider=email",
      }),
    ).toBeNull();
  });
});

describe("overlayAuthFlowErrorOnRedirectUrl", () => {
  it("replaces EmailSignin with the real flow error", () => {
    expect(
      overlayAuthFlowErrorOnRedirectUrl(
        "http://localhost:3003/api/auth/error?error=EmailSignin",
        "RATE_LIMITED",
      ),
    ).toBe("http://localhost:3003/api/auth/error?error=RATE_LIMITED");
  });

  it("sets error on a URL that had none", () => {
    expect(
      overlayAuthFlowErrorOnRedirectUrl(
        "http://localhost:3003/login",
        "TURNSTILE_FAILED",
      ),
    ).toBe("http://localhost:3003/login?error=TURNSTILE_FAILED");
  });
});
