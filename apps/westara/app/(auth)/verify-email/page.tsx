import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { VerifyEmailScreen } from "@/components/auth/verify-email-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { normalizeAuthEmailParam } from "@/lib/auth/email-verification-shared";
import { getAuthChromeHrefs } from "@/lib/deployment/auth-chrome-hrefs";
import { isSaaS } from "@/lib/deployment/mode";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.verifyEmail");
  return { title: t("title"), description: t("description") };
}

function VerifyFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-6">
      <div className="w-full max-w-[23.5rem] space-y-4">
        <Skeleton className="mx-auto size-11 rounded-full" />
        <Skeleton className="mx-auto h-8 w-48" />
        <Skeleton className="mx-auto h-4 w-64 max-w-full" />
        <Skeleton className="mt-2 h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}

type VerifyEmailPageProps = {
  searchParams: Promise<{
    email?: string | string[];
    token?: string | string[];
    callbackUrl?: string | string[];
  }>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return undefined;
}

/**
 * Do not consume the token on GET — mail scanners / Safe Links would verify
 * the address without the captain clicking. Confirm is a POST from the screen.
 */
export default async function VerifyEmailPage({
  searchParams,
}: VerifyEmailPageProps) {
  const [params, registrationEnabled, chrome] = await Promise.all([
    searchParams,
    isSaaS() ? resolveRegistrationEnabled() : Promise.resolve(false),
    getAuthChromeHrefs(),
  ]);
  const email = normalizeAuthEmailParam(firstParam(params.email));
  const showSignUp = isSaaS() && registrationEnabled;

  return (
    <Suspense fallback={<VerifyFallback />}>
      <VerifyEmailScreen
        showSignUp={showSignUp}
        privacyHref={chrome.privacyHref}
        siteHomeHref={chrome.siteHomeHref}
        initialEmail={email}
      />
    </Suspense>
  );
}
