import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { SignUpScreen } from "@/components/auth/sign-up-screen";
import { safeAuthCallbackPath } from "@/lib/auth/auth-callback-shared";
import { resolveAuthPanelVariant } from "@/lib/auth/auth-panel-variant-shared";
import { getSession } from "@/lib/auth/session";
import { isCaptainTwoFactorPendingSession } from "@/lib/auth/two-factor-shared";
import { getSaasTrialDays } from "@/lib/billing/config";
import { getAuthChromeHrefs } from "@/lib/deployment/auth-chrome-hrefs";
import { isSaaS, isSovereign } from "@/lib/deployment/mode";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import {
  householdInviteTokenFromCallback,
  parseHouseholdInviteToken,
} from "@/lib/household/household-invite-auth-shared";
import { getInvitePreviewByToken } from "@/lib/household/invites";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.signUp");
  return { title: t("title"), description: t("description") };
}

function firstSearchParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0]?.trim() ?? "";
  return value?.trim() ?? "";
}

type SignUpPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  // Self-hosted installs have no public enrolment, not even with an invite
  // token: accounts come from the admin CLIs.
  if (isSovereign()) {
    notFound();
  }
  const saas = isSaaS();

  const [params, session] = await Promise.all([
    searchParams ??
      Promise.resolve({} as Record<string, string | string[] | undefined>),
    getSession(),
  ]);
  if (session && !isCaptainTwoFactorPendingSession(session)) {
    redirect(safeAuthCallbackPath(firstSearchParam(params.callbackUrl)));
  }

  const inviteToken =
    parseHouseholdInviteToken(firstSearchParam(params.inviteToken)) ||
    householdInviteTokenFromCallback(firstSearchParam(params.callbackUrl));

  const [preview, registrationEnabled, chrome] = await Promise.all([
    inviteToken ? getInvitePreviewByToken(inviteToken) : Promise.resolve(null),
    resolveRegistrationEnabled(),
    getAuthChromeHrefs(),
  ]);

  let lockedEmail = "";
  let liveInviteToken = "";
  if (inviteToken && preview && !preview.expired) {
    lockedEmail = preview.email;
    liveInviteToken = inviteToken;
  }

  if (!registrationEnabled && !liveInviteToken) {
    redirect(saas ? "/login?registration=closed" : "/login");
  }

  const trialDays = saas ? getSaasTrialDays() : 0;
  const panelVariant = resolveAuthPanelVariant({
    isSaas: saas,
    isSignUpPage: true,
    trialDays: liveInviteToken ? 0 : trialDays,
    callbackUrl: firstSearchParam(params.callbackUrl),
    via: firstSearchParam(params.via),
  });

  // No Suspense around the screen: nothing in it waits, and React would send
  // the placeholder first, which is an empty page in the app's black.
  return (
    <SignUpScreen
      trialDays={trialDays}
      panelVariant={panelVariant}
      privacyHref={chrome.privacyHref}
      siteHomeHref={chrome.siteHomeHref}
      lockedEmail={lockedEmail || undefined}
      householdInviteToken={liveInviteToken || undefined}
    />
  );
}
