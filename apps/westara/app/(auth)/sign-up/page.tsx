import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { SignUpScreen } from "@/components/auth/sign-up-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { safeAuthCallbackPath } from "@/lib/auth/auth-callback-shared";
import { getSession } from "@/lib/auth/session";
import { isCaptainTwoFactorPendingSession } from "@/lib/auth/two-factor-shared";
import { getSaasTrialDays } from "@/lib/billing/config";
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
  const t = await getTranslations("pages.signUp");
  return { title: t("title"), description: t("description") };
}

function SignUpFallback() {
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

type SignUpPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  const saas = isSaaS();
  if (!saas && (await sovereignSetupNeeded())) {
    redirect("/setup");
  }

  const params = (await searchParams) ?? {};
  const session = await getSession();
  if (session && !isCaptainTwoFactorPendingSession(session)) {
    redirect(safeAuthCallbackPath(firstSearchParam(params.callbackUrl)));
  }

  const inviteToken =
    parseHouseholdInviteToken(firstSearchParam(params.inviteToken)) ||
    householdInviteTokenFromCallback(firstSearchParam(params.callbackUrl));

  let lockedEmail = "";
  let liveInviteToken = "";
  if (inviteToken) {
    const preview = await getInvitePreviewByToken(inviteToken);
    if (preview && !preview.expired) {
      lockedEmail = preview.email;
      liveInviteToken = inviteToken;
    }
  }

  if (!(await resolveRegistrationEnabled()) && !liveInviteToken) {
    redirect(saas ? "/login?registration=closed" : "/login");
  }

  const chrome = await getAuthChromeHrefs();

  return (
    <Suspense fallback={<SignUpFallback />}>
      <SignUpScreen
        trialDays={saas ? getSaasTrialDays() : 0}
        privacyHref={chrome.privacyHref}
        siteHomeHref={chrome.siteHomeHref}
        lockedEmail={lockedEmail || undefined}
        householdInviteToken={liveInviteToken || undefined}
      />
    </Suspense>
  );
}
