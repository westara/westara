import { describe, expect, it } from "vitest";

import { oauthExplicitLinkCallbackAction } from "./oauth-explicit-link-callback-shared";

describe("oauthExplicitLinkCallbackAction", () => {
  it("deny stays deny", () => {
    expect(
      oauthExplicitLinkCallbackAction({
        kind: "deny",
        skipCallbackHandler: false,
        attachUserId: null,
      }),
    ).toBe("deny");
  });

  it("Google Settings with a session continues into callbackHandler", () => {
    expect(
      oauthExplicitLinkCallbackAction({
        kind: "allow",
        reason: "explicit_link",
        skipCallbackHandler: false,
        attachUserId: "u1",
      }),
    ).toBe("continue");
  });

  it("Apple form_post HMAC explicit_link adapter-links and redirects", () => {
    expect(
      oauthExplicitLinkCallbackAction({
        kind: "allow",
        reason: "explicit_link",
        skipCallbackHandler: true,
        attachUserId: "u1",
      }),
    ).toBe("adapter_link_redirect");
  });

  it("skip without a verified userId fail-closes", () => {
    expect(
      oauthExplicitLinkCallbackAction({
        kind: "allow",
        reason: "explicit_link",
        skipCallbackHandler: true,
        attachUserId: null,
      }),
    ).toBe("deny");
  });

  it("new_user never adapter-links", () => {
    expect(
      oauthExplicitLinkCallbackAction({
        kind: "allow",
        reason: "new_user",
        skipCallbackHandler: false,
        attachUserId: null,
      }),
    ).toBe("continue");
  });
});
