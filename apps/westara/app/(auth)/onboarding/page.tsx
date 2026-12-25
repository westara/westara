import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { getSession } from "@/lib/auth/session";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import { ensureCaptainProfileShellSafe } from "@/lib/captain/profile/ensure-captain-profile";
import {
  getCaptainFocus,
  getUserLocale,
  setUserLocale,
} from "@/lib/captain/profile/user-settings";
import { getUserEntitlements } from "@/lib/entitlements/access";
import { DEFAULT_CAPTAIN_LOCALE } from "@/lib/i18n/config";
import { readCaptainLocaleFromRequestCookies } from "@/lib/i18n/locale-preference";
import { logger } from "@/lib/logger";
import { ONBOARDING_HANDOFF_PATH } from "@/lib/onboarding/onboarding-handoff-shared";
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
  if (!isPreferenceWizardEnabled()) {
    redirect(ONBOARDING_HANDOFF_PATH);
  }

  // Promote browser locale into profile only when profile is still the
  // default EN (first-run / pre-auth EN|DE toggle). Soft-fail always.
  const [, captainFocus, planId] = await Promise.all([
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
    getUserEntitlements(userId)
      .then((snapshot) => snapshot.planId)
      .catch((error) => {
        logger.error("onboarding.plan_failed", {
          userId,
          message: error instanceof Error ? error.message : String(error),
        });
        return null;
      }),
  ]);

  return (
    <OnboardingWizard
      initialDisplayName={displayName}
      initialCaptainFocus={captainFocus}
      sessionEmail={sessionEmail}
      planId={planId}
    />
  );
}
