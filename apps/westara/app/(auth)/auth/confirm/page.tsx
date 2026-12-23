import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { ConfirmSignInScreen } from "@/components/auth/confirm-sign-in-screen";
import {
  appendCallbackQuery,
  safeAuthCallbackPath,
} from "@/lib/auth/auth-callback-shared";
import {
  browserAskedForEmailLink,
  EMAIL_LINK_BROWSER_COOKIE,
} from "@/lib/auth/email-link-browser";
import {
  EMAIL_LINK_NEW_ACCOUNT_PARAM,
  EMAIL_LINK_SIGNUP_PARAM,
  isPrefetchRequest,
} from "@/lib/auth/email-link-handoff-shared";
import { normalizeAuthEmailParam } from "@/lib/auth/email-verification-shared";
import { buildMagicLinkCallbackUrl } from "@/lib/auth/magic-link";
import { getAuthChromeHrefs } from "@/lib/deployment/auth-chrome-hrefs";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.confirmSignIn");
  return { title: t("title"), description: t("description") };
}

export default async function ConfirmSignInPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const one = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  };
  const token = one("token");
  const email = one("email");
  const callbackUrl = one("callbackUrl") || "/bridge";

  const baseUrl =
    process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "http://localhost:3003";
  const signInHref =
    token && email
      ? buildMagicLinkCallbackUrl(baseUrl, {
          token,
          email,
          callbackUrl,
          signup: one(EMAIL_LINK_SIGNUP_PARAM) || undefined,
        })
      : null;

  if (signInHref) {
    const cookieValue = (await cookies()).get(EMAIL_LINK_BROWSER_COOKIE)?.value;
    if (
      browserAskedForEmailLink({ cookieValue, email }) &&
      !isPrefetchRequest(await headers())
    ) {
      redirect(signInHref);
    }
  }

  const chrome = await getAuthChromeHrefs();
  const known = normalizeAuthEmailParam(email);
  const retryPath = known
    ? `/login?magic=1&email=${encodeURIComponent(known)}`
    : "/login?magic=1";

  return (
    <ConfirmSignInScreen
      email={email}
      signInHref={signInHref}
      newAccount={one(EMAIL_LINK_NEW_ACCOUNT_PARAM) === "1"}
      retryHref={appendCallbackQuery(
        retryPath,
        safeAuthCallbackPath(callbackUrl, "") || undefined,
      )}
      siteHomeHref={chrome.siteHomeHref}
      privacyHref={chrome.privacyHref}
    />
  );
}
