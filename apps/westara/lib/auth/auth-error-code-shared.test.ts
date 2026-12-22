import { describe, expect, it } from "vitest";

import { authErrorCopyKey } from "./auth-error-code-shared";

describe("authErrorCopyKey", () => {
  it("maps known NextAuth and authorize codes", () => {
    expect(authErrorCopyKey("EmailSignin")).toBe("emailSignin");
    expect(authErrorCopyKey("CredentialsSignin")).toBe("credentialsSignin");
    expect(authErrorCopyKey("RATE_LIMITED")).toBe("rateLimited");
    expect(authErrorCopyKey("TURNSTILE_FAILED")).toBe("turnstileFailed");
    expect(authErrorCopyKey("Verification")).toBe("verification");
    expect(authErrorCopyKey("EmailCreateAccount")).toBe(
      "couldNotCreateAccount",
    );
    expect(authErrorCopyKey("OAuthAccountNotLinked")).toBe(
      "oauthAccountNotLinked",
    );
    expect(authErrorCopyKey("OAUTH_ACCOUNT_NOT_LINKED")).toBe(
      "oauthAccountNotLinked",
    );
    expect(authErrorCopyKey("OAUTH_REGISTRATION_CLOSED")).toBe(
      "oauthRegistrationClosed",
    );
    expect(authErrorCopyKey("OAUTH_INVITE_EMAIL_MISMATCH")).toBe(
      "oauthInviteEmailMismatch",
    );
    expect(authErrorCopyKey("OAUTH_APPLE_RELAY_INVITE")).toBe(
      "oauthAppleRelayInvite",
    );
    expect(authErrorCopyKey("OAUTH_EMAIL_UNVERIFIED")).toBe(
      "oauthEmailUnverified",
    );
    expect(authErrorCopyKey("OAUTH_DISABLED")).toBe("oauthDisabled");
    expect(authErrorCopyKey("OAUTH_LINK_REQUIRES_INTENT")).toBe(
      "oauthLinkRequiresIntent",
    );
    expect(authErrorCopyKey("OAUTH_LINK_EMAIL_MISMATCH")).toBe(
      "oauthLinkEmailMismatch",
    );
  });

  it("maps CSRF and the literal undefined query to generic failure", () => {
    expect(authErrorCopyKey("CSRF")).toBe("signInFailed");
    expect(authErrorCopyKey("undefined")).toBe("signInFailed");
    expect(authErrorCopyKey("")).toBe("signInFailed");
    expect(authErrorCopyKey("Callback")).toBe("signInFailed");
  });

  it("does not treat Postgres UUID failures as a known code", () => {
    expect(
      authErrorCopyKey(
        'Error: invalid input syntax for type uuid: "captain@example.com"',
      ),
    ).toBe("signInFailed");
  });
});
