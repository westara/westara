import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import {
  ConfirmEmailChangeScreen,
  type ConfirmEmailChangeState,
} from "@/components/auth/confirm-email-change-screen";
import { readEmailChangeLink } from "@/lib/auth/email-change";
import { getApiUserId } from "@/lib/auth/session";
import { getAuthChromeHrefs } from "@/lib/deployment/auth-chrome-hrefs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.verifyEmail");
  // The link in the address bar opens an account.
  return { title: t("title"), referrer: "no-referrer", robots: "noindex" };
}

type ConfirmEmailPageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

/**
 * Link to a new sign-in email. Only reads: mail scanners open links, so the
 * change is a POST from the button.
 */
export default async function ConfirmEmailPage({
  searchParams,
}: ConfirmEmailPageProps) {
  const [params, userId, chrome] = await Promise.all([
    searchParams,
    getApiUserId(),
    getAuthChromeHrefs(),
  ]);
  const token = typeof params.token === "string" ? params.token.trim() : "";
  const link = token ? await readEmailChangeLink(token) : null;
  const state: ConfirmEmailChangeState = !link
    ? "invalid"
    : link.state === "done"
      ? "done"
      : link.userId === userId
        ? "confirm"
        : link.hasPassword
          ? "password"
          : "sign-in";
  return (
    <ConfirmEmailChangeScreen
      initial={state}
      email={link?.email ?? ""}
      token={token}
      hasPassword={link?.hasPassword ?? false}
      otherAccount={link != null && userId != null && link.userId !== userId}
      signedIn={link ? link.userId === userId : userId != null}
      privacyHref={chrome.privacyHref}
      siteHomeHref={chrome.siteHomeHref}
    />
  );
}
