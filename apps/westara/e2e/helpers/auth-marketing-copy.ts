import deAuth from "../../lib/i18n/namespace-snippets/auth-marketing-de.json";
import enAuth from "../../lib/i18n/namespace-snippets/auth-marketing-en.json";

export type AuthMarketingLocale = "en" | "de";

type AuthMarketingMessages = (typeof enAuth)["auth"];

export function authMarketingCopy(
  locale: AuthMarketingLocale = "en",
): AuthMarketingMessages {
  return locale === "de" ? deAuth.auth : enAuth.auth;
}

/** A headline as a reader sees it, without the `<em>` marks. */
export function plainHeadline(text: string): string {
  return text.replace(/<[^>]+>/g, "");
}
