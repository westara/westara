import { describe, expect, it } from "vitest";

import {
  type OauthSignInPolicyInput,
  oauthSignInPolicy,
} from "./oauth-sign-in-policy-shared";

function base(
  overrides: Partial<OauthSignInPolicyInput> = {},
): OauthSignInPolicyInput {
  return {
    deploymentMode: "saas",
    socialLoginEnabled: true,
    provider: "google",
    providerConfigured: true,
    email: "user@example.com",
    emailVerified: true,
    isPrivateEmail: false,
    existingByAccount: false,
    existingByEmail: false,
    signedInUserId: null,
    signedInEmail: null,
    linkIntent: false,
    registrationEnabled: true,
    ...overrides,
    invite: {
      live: false,
      invitedEmail: null,
      callbackIsInvite: false,
      ...overrides.invite,
    },
  };
}

describe("oauthSignInPolicy", () => {
  it("sovereign any → DISABLED", () => {
    expect(
      oauthSignInPolicy(
        base({
          deploymentMode: "sovereign",
          existingByAccount: true,
          socialLoginEnabled: true,
          providerConfigured: true,
        }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_DISABLED" });
  });

  it("flag off → DISABLED even with existingByAccount", () => {
    expect(
      oauthSignInPolicy(
        base({ socialLoginEnabled: false, existingByAccount: true }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_DISABLED" });
  });

  it("not configured → DISABLED even with existingByAccount", () => {
    expect(
      oauthSignInPolicy(
        base({ providerConfigured: false, existingByAccount: true }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_DISABLED" });
  });

  it("existingByAccount + saas + flag on + configured → existing_oauth", () => {
    expect(oauthSignInPolicy(base({ existingByAccount: true }))).toEqual({
      kind: "allow",
      reason: "existing_oauth",
    });
  });

  it("no email → UNVERIFIED", () => {
    expect(oauthSignInPolicy(base({ email: null }))).toEqual({
      kind: "deny",
      code: "OAUTH_EMAIL_UNVERIFIED",
    });
  });

  it("unverified google → UNVERIFIED", () => {
    expect(
      oauthSignInPolicy(base({ provider: "google", emailVerified: false })),
    ).toEqual({ kind: "deny", code: "OAUTH_EMAIL_UNVERIFIED" });
  });

  it("signed in no intent → LINK_REQUIRES_INTENT", () => {
    expect(
      oauthSignInPolicy(base({ signedInUserId: "u1", linkIntent: false })),
    ).toEqual({ kind: "deny", code: "OAUTH_LINK_REQUIRES_INTENT" });
  });

  it("existingByEmail collision signed out → ACCOUNT_NOT_LINKED", () => {
    expect(
      oauthSignInPolicy(
        base({
          existingByEmail: true,
          existingByAccount: false,
          signedInUserId: null,
        }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_ACCOUNT_NOT_LINKED" });
  });

  it("closed reg no invite → REGISTRATION_CLOSED", () => {
    expect(
      oauthSignInPolicy(
        base({
          registrationEnabled: false,
          invite: {
            live: false,
            invitedEmail: null,
            callbackIsInvite: false,
          },
        }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_REGISTRATION_CLOSED" });
  });

  it("open + live invite email mismatch → INVITE_EMAIL_MISMATCH", () => {
    expect(
      oauthSignInPolicy(
        base({
          registrationEnabled: true,
          email: "other@example.com",
          invite: {
            live: true,
            invitedEmail: "invited@example.com",
            callbackIsInvite: true,
          },
        }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_INVITE_EMAIL_MISMATCH" });
  });

  it("apple relay + invite live → APPLE_RELAY_INVITE", () => {
    expect(
      oauthSignInPolicy(
        base({
          provider: "apple",
          isPrivateEmail: true,
          invite: {
            live: true,
            invitedEmail: "invited@example.com",
            callbackIsInvite: false,
          },
        }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_APPLE_RELAY_INVITE" });
  });

  it("apple relay mailbox without is_private_email claim → APPLE_RELAY_INVITE", () => {
    expect(
      oauthSignInPolicy(
        base({
          provider: "apple",
          email: "hidden@privaterelay.appleid.com",
          isPrivateEmail: false,
          invite: {
            live: true,
            invitedEmail: "invited@example.com",
            callbackIsInvite: true,
          },
        }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_APPLE_RELAY_INVITE" });
  });

  it("apple relay + callbackIsInvite → APPLE_RELAY_INVITE", () => {
    expect(
      oauthSignInPolicy(
        base({
          provider: "apple",
          isPrivateEmail: true,
          invite: {
            live: false,
            invitedEmail: null,
            callbackIsInvite: true,
          },
        }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_APPLE_RELAY_INVITE" });
  });

  it("new user open registration → new_user", () => {
    expect(oauthSignInPolicy(base())).toEqual({
      kind: "allow",
      reason: "new_user",
    });
  });

  it("closed + live exact email, not apple relay → new_user", () => {
    expect(
      oauthSignInPolicy(
        base({
          registrationEnabled: false,
          email: "invited@example.com",
          provider: "google",
          isPrivateEmail: false,
          invite: {
            live: true,
            invitedEmail: "invited@example.com",
            callbackIsInvite: true,
          },
        }),
      ),
    ).toEqual({ kind: "allow", reason: "new_user" });
  });

  it("signed in + linkIntent matching email → explicit_link", () => {
    expect(
      oauthSignInPolicy(
        base({
          signedInUserId: "u1",
          signedInEmail: "user@example.com",
          linkIntent: true,
          existingByAccount: false,
          existingByEmail: false,
        }),
      ),
    ).toEqual({ kind: "allow", reason: "explicit_link" });
  });

  it("explicit link works when public registration is closed", () => {
    expect(
      oauthSignInPolicy(
        base({
          signedInUserId: "u1",
          signedInEmail: "user@example.com",
          linkIntent: true,
          registrationEnabled: false,
        }),
      ),
    ).toEqual({ kind: "allow", reason: "explicit_link" });
  });

  it("explicit Google link with a different mailbox → LINK_EMAIL_MISMATCH", () => {
    expect(
      oauthSignInPolicy(
        base({
          signedInUserId: "u1",
          signedInEmail: "captain@example.com",
          email: "other@gmail.com",
          linkIntent: true,
        }),
      ),
    ).toEqual({ kind: "deny", code: "OAUTH_LINK_EMAIL_MISMATCH" });
  });

  it("explicit Apple relay mailbox without is_private_email claim is allowed", () => {
    expect(
      oauthSignInPolicy(
        base({
          provider: "apple",
          signedInUserId: "u1",
          signedInEmail: "captain@example.com",
          email: "xyz@privaterelay.appleid.com",
          isPrivateEmail: false,
          linkIntent: true,
        }),
      ),
    ).toEqual({ kind: "allow", reason: "explicit_link" });
  });

  it("explicit Apple Hide My Email link is allowed", () => {
    expect(
      oauthSignInPolicy(
        base({
          provider: "apple",
          signedInUserId: "u1",
          signedInEmail: "captain@example.com",
          email: "xyz@privaterelay.appleid.com",
          isPrivateEmail: true,
          linkIntent: true,
        }),
      ),
    ).toEqual({ kind: "allow", reason: "explicit_link" });
  });

  it("existing oauth still allowed when registration closed", () => {
    expect(
      oauthSignInPolicy(
        base({
          existingByAccount: true,
          registrationEnabled: false,
        }),
      ),
    ).toEqual({ kind: "allow", reason: "existing_oauth" });
  });
});
