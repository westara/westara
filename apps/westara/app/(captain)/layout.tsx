import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BudgetCustomCategoriesHydrator } from "@/components/captain/budget/budget-custom-categories-hydrator";
import { BudgetPlatformOverridesHydrator } from "@/components/captain/budget/budget-platform-overrides-hydrator";
import { CaptainShell } from "@/components/captain/captain-shell";
import { LoanObligationHost } from "@/components/captain/contracts/loan-obligation-host";
import { FullClientMessagesProvider } from "@/components/captain/full-client-messages-provider";
import { ParkedPreferenceFinish } from "@/components/captain/parked-preference-finish";
import { SplashShellMilestone } from "@/components/captain/splash-b";
import { WhatsNewReleaseHost } from "@/components/captain/whats-new/whats-new-release-sheet";
import { getSession } from "@/lib/auth/session";
import { getBudgetCustomCategoriesForActor } from "@/lib/captain/budget/budget-custom-categories";
import { getBudgetPlatformOverrides } from "@/lib/captain/budget/budget-platform-overrides";
import { parseActualsSplitEnabled } from "@/lib/captain/budget/budget-split-shared";
import { actorHasPortemonnaieAccount } from "@/lib/captain/budget/portemonnaie-account";
import { normalizeCaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { resolveContractsModuleEnabled } from "@/lib/captain/core/contracts-preference-shared";
import { resolveIlliquidModuleEnabled } from "@/lib/captain/core/illiquid-preference-shared";
import { resolveIbkrConnectOfferedForShell } from "@/lib/captain/ibkr-connect/ibkr-connect-shell";
import { getCaptainDisplayIdentity } from "@/lib/captain/profile";
import { ensureCaptainProfileShellSafe } from "@/lib/captain/profile/ensure-captain-profile";
import {
  getUserLocale,
  getUserShellSettings,
  setUserLocale,
} from "@/lib/captain/profile/user-settings";
import { resolveReportsAccess } from "@/lib/captain/reports/reports-access-shared";
import { CAPTAIN_SIDEBAR_COLLAPSED_COOKIE } from "@/lib/captain/theme/shell-html-props-shared";
import { loadWhatsNewRelease } from "@/lib/captain/whats-new/whats-new-service";
import { actorBelongsToDemoHousehold } from "@/lib/demo/demo-user-ids";
import { isSaaS } from "@/lib/deployment/mode";
import { hasFeatureAccess } from "@/lib/entitlements/catalog-shared";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";
import { getHouseholdChrome } from "@/lib/household/household-chrome";
import { DEFAULT_CAPTAIN_LOCALE } from "@/lib/i18n/config";
import { readCaptainLocaleFromRequestCookies } from "@/lib/i18n/locale-preference";
import { opensOnboardingPage } from "@/lib/onboarding/calm-onboarding-switch";
import { CAPTAIN_REQUEST_PATH_HEADER } from "@/lib/onboarding/captain-request-path-shared";
import {
  ensureCaptainDay0Ready,
  getOnboardingStatus,
  unknownOnboardingStatus,
} from "@/lib/onboarding/onboarding-service";
import { resolveParkedCaptainEntry } from "@/lib/onboarding/preference-wizard-shared";
import { isOpsEnabled } from "@/lib/ops/ops-exposure-shared";
import { isStaffUser } from "@/lib/ops/staff-roles";
import { AiAutoInsightsProvider } from "@/providers/ai-auto-insights-provider";
import { CaptainEntitlementsBridge } from "@/providers/captain-entitlements-bridge";
import { CaptainRadarAccessProvider } from "@/providers/captain-radar-access";
import { CaptainReportsAccessProvider } from "@/providers/captain-reports-access";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata");

  return {
    title: {
      template: `%s ${t("captainTitleSuffix")}`,
      default: t("captainDefaultTitle"),
    },
  };
}

/**
 * Authenticated Captain shell — AquaDock-style sidebar + top bar + mobile nav.
 */
/**
 * Sync boundary above the awaited shell: the root <html>/<body> (and the
 * splash, its first child) flush before session/onboarding/shell data
 * resolve. HTTP redirects for signed-out and onboarding run in proxy.ts;
 * the redirects below stay as a backstop.
 */
export default function CaptainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={<div aria-hidden="true" className="min-h-dvh bg-background" />}
    >
      <FullClientMessagesProvider>
        <CaptainLayoutContent>{children}</CaptainLayoutContent>
      </FullClientMessagesProvider>
    </Suspense>
  );
}

async function CaptainLayoutContent({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  const userId = session?.user?.id;

  // Backfill profiles + user_settings shells for legacy sessions so layout
  // data reads and later settings upserts never hit FK 500s.
  // Day-0: ensure the household. Parked captains finish preferences in the browser.
  if (userId) {
    await ensureCaptainProfileShellSafe(userId, {
      displayName: session?.user?.name ?? "",
    });
    await ensureCaptainDay0Ready(userId, {
      email: session?.user?.email ?? null,
      displayName: session?.user?.name ?? null,
    }).catch((error) => {
      console.error("[captain-layout] day0 bootstrap", error);
    });
  }

  const onboarding = userId
    ? await getOnboardingStatus(userId).catch((error) => {
        console.error("[captain-layout] onboarding status", error);
        // Fail closed: never let a status blip skip required onboarding.
        return unknownOnboardingStatus();
      })
    : null;
  if (onboarding?.requiresOnboarding) {
    if (await opensOnboardingPage()) {
      redirect("/onboarding");
    }
    if (userId) {
      // Same cookie promote the wizard page did, so a DE browser is not stuck on EN.
      try {
        const cookieLocale = await readCaptainLocaleFromRequestCookies();
        if (cookieLocale && cookieLocale !== DEFAULT_CAPTAIN_LOCALE) {
          const storedLocale = await getUserLocale(userId);
          if (storedLocale === DEFAULT_CAPTAIN_LOCALE) {
            await setUserLocale(userId, cookieLocale);
          }
        }
      } catch (error) {
        console.error("[captain-layout] locale promote", error);
      }
    }
    const requestPath = (await headers()).get(CAPTAIN_REQUEST_PATH_HEADER);
    const parkedEntry = resolveParkedCaptainEntry(requestPath);
    if (parkedEntry) redirect(parkedEntry);
  }

  const showWhatsNew = Boolean(userId) && !onboarding?.requiresOnboarding;

  // Soft-fail non-critical shell data so a Neon blip / cache revalidation
  // ErrorEvent cannot take down every captain page with the generic boundary.
  const [
    shellSettings,
    identity,
    entitlements,
    isStaff,
    budgetCustomCategories,
    budgetPlatformOverrides,
    householdChrome,
    ibkrConnectOffered,
    demoHousehold,
    whatsNewRelease,
    portemonnaieNavEnabled,
    cookieStore,
  ] = userId
    ? await Promise.all([
        getUserShellSettings(userId).catch((error) => {
          console.error("[captain-layout] shell settings", error);
          return null;
        }),
        getCaptainDisplayIdentity(userId).catch((error) => {
          console.error("[captain-layout] display identity", error);
          return null;
        }),
        getEntitlementsForUser(userId).catch((error) => {
          console.error("[captain-layout] entitlements", error);
          return null;
        }),
        // Staff = ops admin (staff_roles + legacy ADMIN_USER_IDS).
        // Fail-closed on DB errors — same gate as Radar product preview.
        isStaffUser(userId).catch(() => false),
        getBudgetCustomCategoriesForActor(userId).catch((error) => {
          console.error("[captain-layout] budget custom categories", error);
          return [];
        }),
        getBudgetPlatformOverrides().catch((error) => {
          console.error("[captain-layout] budget platform overrides", error);
          return [];
        }),
        getHouseholdChrome(userId).catch((error) => {
          console.error("[captain-layout] household chrome", error);
          return null;
        }),
        resolveIbkrConnectOfferedForShell(),
        actorBelongsToDemoHousehold(userId).catch((error) => {
          console.error("[captain-layout] demo household", error);
          return false;
        }),
        showWhatsNew
          ? getLocale()
              .then((locale) => loadWhatsNewRelease(userId, locale))
              .catch((error) => {
                console.error("[captain-layout] whats new", error);
                return null;
              })
          : Promise.resolve(null),
        actorHasPortemonnaieAccount(userId).catch((error) => {
          console.error("[captain-layout] portemonnaie nav", error);
          return false;
        }),
        cookies(),
      ])
    : [
        null,
        null,
        null,
        false,
        [],
        [],
        null,
        false,
        false,
        null,
        false,
        await cookies(),
      ];

  // Ops console is SaaS-only and off unless OPS_ENABLED; Radar coming-soon
  // preview follows staff in any mode.
  const hasOpsAccess = isSaaS() && isOpsEnabled(process.env) && isStaff;
  const showRadarNav = isStaff;
  const reportsAllowed = resolveReportsAccess({
    saas: isSaaS(),
    entitlements,
  });

  const sidebarCookie = cookieStore.get(
    CAPTAIN_SIDEBAR_COLLAPSED_COOKIE,
  )?.value;
  const initialSidebarCollapsed = sidebarCookie === "1";
  const shellEmail = identity?.email ?? session?.user?.email ?? null;

  return (
    <>
      <SplashShellMilestone />
      {/* Reached only on the parked flow: the question page redirected above. */}
      {onboarding?.requiresOnboarding && userId ? (
        <ParkedPreferenceFinish
          userId={userId}
          displayName={identity?.displayName ?? session?.user?.name ?? null}
          captainFocus={shellSettings?.captainFocus ?? null}
        />
      ) : null}
      <CaptainEntitlementsBridge entitlements={entitlements} />
      <CaptainRadarAccessProvider allowed={showRadarNav}>
        <AiAutoInsightsProvider
          autoInsightsOff={shellSettings?.aiAutoInsightsOff ?? false}
        >
          <CaptainReportsAccessProvider allowed={reportsAllowed}>
            <CaptainShell
              userEmail={shellEmail}
              userDisplayName={identity?.displayName}
              baseCurrency={identity?.baseCurrency}
              userId={userId ?? null}
              initialSidebarCollapsed={initialSidebarCollapsed}
              hasUserSession={Boolean(userId)}
              onboardingCompletedAt={onboarding?.completedAt ?? null}
              demoHousehold={demoHousehold}
              captainFocus={shellSettings?.captainFocus ?? null}
              illiquidEnabled={resolveIlliquidModuleEnabled({
                entitled: entitlements
                  ? hasFeatureAccess(entitlements, "illiquid_assets")
                  : false,
                preference: shellSettings?.illiquidEnabled,
              })}
              contractsEnabled={resolveContractsModuleEnabled({
                focus: normalizeCaptainFocus(shellSettings?.captainFocus),
                entitled: entitlements
                  ? hasFeatureAccess(entitlements, "household_contracts")
                  : !isSaaS(),
              })}
              portemonnaieNavEnabled={portemonnaieNavEnabled}
              actualsSplitEnabled={parseActualsSplitEnabled(
                process.env.ACTUALS_SPLIT_ENABLED,
              )}
              hasOpsAccess={hasOpsAccess}
              householdChrome={householdChrome}
              ibkrConnectOffered={ibkrConnectOffered}
              sovereign={!isSaaS()}
            >
              <WhatsNewReleaseHost release={whatsNewRelease} />
              <BudgetPlatformOverridesHydrator
                overrides={budgetPlatformOverrides}
              >
                <BudgetCustomCategoriesHydrator
                  categories={budgetCustomCategories}
                >
                  <LoanObligationHost>{children}</LoanObligationHost>
                </BudgetCustomCategoriesHydrator>
              </BudgetPlatformOverridesHydrator>
            </CaptainShell>
          </CaptainReportsAccessProvider>
        </AiAutoInsightsProvider>
      </CaptainRadarAccessProvider>
    </>
  );
}
