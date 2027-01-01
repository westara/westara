import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { CalmOnboardingFlow } from "@/components/onboarding/calm-onboarding-flow";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { getSession } from "@/lib/auth/session";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import { ensureCaptainProfileShellSafe } from "@/lib/captain/profile/ensure-captain-profile";
import {
  getCaptainFocus,
  getUserLocale,
  setUserLocale,
} from "@/lib/captain/profile/user-settings";
import { getUserEntitlements } from "@/lib/entitlements/access";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { DEFAULT_CAPTAIN_LOCALE } from "@/lib/i18n/config";
import { readCaptainLocaleFromRequestCookies } from "@/lib/i18n/locale-preference";
import { logger } from "@/lib/logger";
import { resolveCalmScreens } from "@/lib/onboarding/calm-onboarding-shared";
import { isCalmOnboardingEnabled } from "@/lib/onboarding/calm-onboarding-switch";
import { ONBOARDING_HANDOFF_PATH } from "@/lib/onboarding/onboarding-handoff-shared";
import { shouldSkipOnboardingProfileStep } from "@/lib/onboarding/onboarding-profile-defaults-shared";
import { getOnboardingStatus } from "@/lib/onboarding/onboarding-service";
import { isPreferenceWizardEnabled } from "@/lib/onboarding/preference-wizard-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.onboarding");
  return { title: t("title"), description: t("description") };
}

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/onboarding");
  }

  const userId = session.user.id;
  const displayName = session.user.name?.trim() ?? "";
  const sessionEmail = session.user.email?.trim() ?? "";

  // Never let shell bootstrap crash first-run. Safe ensure + soft defaults below.
  await ensureCaptainProfileShellSafe(userId, { displayName });

  const status = await getOnboardingStatus(userId).catch((error) => {
    logger.error("onboarding.status_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
    // Fail closed: a status blip counts as incomplete. Parked captains then
    // open Einrichten; with the wizard on, this page stays.
    return {
      completed: false,
      completedAt: null,
      requiresOnboarding: true,
    };
  });
  if (!status.requiresOnboarding) {
    redirect("/bridge");
  }
  const calm = await isCalmOnboardingEnabled();
  if (!calm && !isPreferenceWizardEnabled()) {
    redirect(ONBOARDING_HANDOFF_PATH);
  }

  // Promote browser locale into profile only when profile is still the
  // default EN (first-run / pre-auth EN|DE toggle). Soft-fail always.
  const [, captainFocus, entitlements] = await Promise.all([
    (async () => {
      try {
        const cookieLocale = await readCaptainLocaleFromRequestCookies();
        if (cookieLocale && cookieLocale !== DEFAULT_CAPTAIN_LOCALE) {
          const storedLocale = await getUserLocale(userId);
          if (storedLocale === DEFAULT_CAPTAIN_LOCALE) {
            await setUserLocale(userId, cookieLocale);
          }
        }
      } catch (error) {
        logger.error("onboarding.locale_promote_failed", {
          userId,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })(),
    getCaptainFocus(userId).catch((error) => {
      logger.error("onboarding.captain_focus_failed", {
        userId,
        message: error instanceof Error ? error.message : String(error),
      });
      return DEFAULT_CAPTAIN_FOCUS;
    }),
    getUserEntitlements(userId).catch((error) => {
      logger.error("onboarding.plan_failed", {
        userId,
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }),
  ]);

  if (calm) {
    const [household, mcpEnabled] = await Promise.all([
      getHouseholdForDataScope(userId).catch(() => null),
      isMcpConnectorEnabled().catch(() => false),
    ]);
    const hasName = shouldSkipOnboardingProfileStep(displayName);
    return (
      <CalmOnboardingFlow
        userId={userId}
        sessionEmail={sessionEmail}
        displayName={hasName ? displayName : ""}
        storedFocus={captainFocus}
        screens={resolveCalmScreens({
          hasName,
          joinedHousehold: Boolean(household && household.ownerId !== userId),
        })}
        mcpEnabled={mcpEnabled}
      />
    );
  }

  return (
    <OnboardingWizard
      initialDisplayName={displayName}
      initialCaptainFocus={captainFocus}
      sessionEmail={sessionEmail}
      planId={entitlements?.planId ?? null}
    />
  );
}
