import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LoginScreen } from "@/components/auth/login-screen";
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
  const t = await getTranslations("pages.login");
  return { title: t("title"), description: t("description") };
}

function firstSearchParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0]?.trim() ?? "";
  return value?.trim() ?? "";
}

type LoginPageProps = {
  searchParams?: Promise<{
    callbackUrl?: string | string[];
    inviteToken?: string | string[];
    via?: string | string[];
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const [params, session] = await Promise.all([
    searchParams ??
      Promise.resolve(
        {} as {
          callbackUrl?: string | string[];
          inviteToken?: string | string[];
          via?: string | string[];
        },
      ),
    getSession(),
  ]);
  const callbackRaw = firstSearchParam(params.callbackUrl);
  const twoFactorPending = isCaptainTwoFactorPendingSession(session);
  if (session && !twoFactorPending) {
    redirect(safeAuthCallbackPath(callbackRaw));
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
  const trialDays = saas ? getSaasTrialDays() : 0;
  const panelVariant = resolveAuthPanelVariant({
    isSaas: saas,
    isSignUpPage: false,
    trialDays,
    callbackUrl: callbackRaw,
    via: firstSearchParam(params.via),
  });

  // No Suspense around the screen: nothing in it waits, and React would send
  // the placeholder first, which is an empty page in the app's black.
  return (
    <LoginScreen
      showSignUpLink={showSignUpLink}
      inviteOnly={inviteOnly}
      liveInviteJoin={liveInviteJoin}
      privacyHref={chrome.privacyHref}
      siteHomeHref={chrome.siteHomeHref}
      twoFactorPending={twoFactorPending}
      sovereignAdminAccounts={isSovereign()}
      panelVariant={panelVariant}
      trialDays={trialDays}
    />
  );
}
