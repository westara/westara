import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ConfirmSignInScreen } from "@/components/auth/confirm-sign-in-screen";
import { buildMagicLinkCallbackUrl } from "@/lib/auth/magic-link";

type PageProps = {
  searchParams: Promise<{
    token?: string;
    email?: string;
    callbackUrl?: string;
  }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.confirmSignIn");
  return { title: t("title"), description: t("description") };
}

export default async function ConfirmSignInPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const token = params.token?.trim();
  const email = params.email?.trim();
  const callbackUrl = params.callbackUrl?.trim() ?? "/bridge";

  const baseUrl =
    process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "http://localhost:3003";

  const signInHref =
    token && email
      ? buildMagicLinkCallbackUrl(baseUrl, { token, email, callbackUrl })
      : null;

  return <ConfirmSignInScreen email={email} signInHref={signInHref} />;
}
