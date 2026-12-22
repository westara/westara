/**
 * NextAuth v4 callbackHandler only links onto the Lax session JWT.
 * Apple form_post drops that cookie; HMAC link-intent is the stand-in.
 * Returning a redirect string from callbacks.signIn skips callbackHandler.
 */

export type OauthExplicitLinkCallbackInput = {
  kind: "allow" | "deny";
  reason?: "existing_oauth" | "new_user" | "explicit_link";
  skipCallbackHandler: boolean;
  attachUserId: string | null;
};

export type OauthExplicitLinkCallbackAction =
  | "deny"
  | "adapter_link_redirect"
  | "continue";

export function oauthExplicitLinkCallbackAction(
  input: OauthExplicitLinkCallbackInput,
): OauthExplicitLinkCallbackAction {
  if (input.kind === "deny") return "deny";
  if (!input.skipCallbackHandler) return "continue";
  if (input.reason === "explicit_link" && input.attachUserId) {
    return "adapter_link_redirect";
  }
  return "deny";
}
