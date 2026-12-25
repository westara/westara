import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LoginScreen } from "@/components/auth/login-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { safeAuthCallbackPath } from "@/lib/auth/auth-callback-shared";
import { getSession } from "@/lib/auth/session";
import { isCaptainTwoFactorPendingSession } from "@/lib/auth/two-factor-shared";
import { getAuthChromeHrefs } from "@/lib/deployment/auth-chrome-hrefs";
import { isSaaS } from "@/lib/deployment/mode";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import {
  householdInviteTokenFromCallback,
  parseHouseholdInviteToken,
} from "@/lib/household/household-invite-auth-shared";
import { getInvitePreviewByToken } from "@/lib/household/invites";
import { sovereignSetupNeeded } from "@/lib/onboarding/setup-service";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.login");
  return { title: t("title"), description: t("description") };
}

function LoginFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Skeleton className="h-[480px] w-full max-w-[420px] rounded-2xl" />
    </div>
  );
}

function firstSearchParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0]?.trim() ?? "";
  return value?.trim() ?? "";
}

type LoginPageProps = {
  searchParams?: Promise<{
    callbackUrl?: string | string[];
    inviteToken?: string | string[];
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const [params, session] = await Promise.all([
    searchParams ??
      Promise.resolve(
        {} as {
          callbackUrl?: string | string[];
          inviteToken?: string | string[];
        },
      ),
    getSession(),
  ]);
  const callbackRaw = firstSearchParam(params.callbackUrl);
  const twoFactorPending = isCaptainTwoFactorPendingSession(session);
  if (session && !twoFactorPending) {
    redirect(safeAuthCallbackPath(callbackRaw));
  }

  if (await sovereignSetupNeeded()) {
    redirect("/setup");
  }

  const callbackPath = safeAuthCallbackPath(callbackRaw);
  const inviteToken =
    householdInviteTokenFromCallback(callbackPath) ||
    parseHouseholdInviteToken(firstSearchParam(params.inviteToken));

  const [preview, allowRegistration, chrome] = await Promise.all([
    inviteToken ? getInvitePreviewByToken(inviteToken) : Promise.resolve(null),
    resolveRegistrationEnabled(),
    getAuthChromeHrefs(),
  ]);
  const liveInviteJoin = Boolean(preview && !preview.expired);
  const saas = isSaaS();
  const showSignUpLink = saas && allowRegistration;
  const inviteOnly = saas && !allowRegistration;

  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginScreen
        allowRegistration={allowRegistration}
        showSignUpLink={showSignUpLink}
        inviteOnly={inviteOnly}
        liveInviteJoin={liveInviteJoin}
        privacyHref={chrome.privacyHref}
        siteHomeHref={chrome.siteHomeHref}
        twoFactorPending={twoFactorPending}
      />
    </Suspense>
  );
}
