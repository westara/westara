"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { CAPTAIN_FOCUS_VALUES } from "@/lib/captain/core/captain-focus-shared";
import { formatMessage } from "@/lib/i18n/message-format";
import { resolveOnboardingContinueLabelKey } from "@/lib/onboarding/onboarding-nav-copy-shared";
import type { OnboardingPlanBadge } from "@/lib/onboarding/onboarding-plan-shared";
import {
  ONBOARDING_STEPS,
  type OnboardingStep,
} from "@/lib/onboarding/onboarding-shared";

export function useOnboardingCopy() {
  const t = useTranslations("onboarding");

  return useMemo(() => {
    const stepLabels = Object.fromEntries(
      ONBOARDING_STEPS.map((step) => [step, t(`shell.steps.${step}`)]),
    ) as Record<(typeof ONBOARDING_STEPS)[number], string>;

    const shellContextForStep = (
      step: OnboardingStep,
      current: number,
      total: number,
    ): { title: string; reassurance: string } => {
      const title = t(`shell.context.${step}.title`);
      if (step === "profile") {
        return {
          title,
          reassurance: t("shell.context.profile.reassurance"),
        };
      }
      if (step === "complete") {
        return {
          title,
          reassurance: t("shell.context.complete.reassurance"),
        };
      }
      return {
        title,
        reassurance: formatMessage(t.raw("shell.stepProgress"), {
          current,
          total,
        }),
      };
    };

    const stepProgressCaption = (
      step: OnboardingStep,
      current: number,
      total: number,
    ): string => {
      // Always honest n/m — matches rail length (including launch).
      if (step === "profile") return t("shell.context.profile.reassurance");
      return formatMessage(t.raw("shell.stepProgress"), { current, total });
    };

    return {
      shell: {
        title: t("shell.title"),
        commandSetup: t("shell.commandSetup"),
        reassurance: t("shell.reassurance"),
        stepOf: (current: number, total: number) =>
          formatMessage(t.raw("shell.stepOf"), { current, total }),
        contextForStep: shellContextForStep,
        stepProgress: stepProgressCaption,
        progressAria: t("shell.progressAria"),
        skipToContent: t("shell.skipToContent"),
        helpDeck: t("shell.helpDeck"),
        signOut: t("shell.signOut"),
        stepLabels,
      },
      defaults: {
        displayName: t("defaults.displayName"),
      },
      profile: {
        title: t("profile.title"),
        description: t("profile.description"),
        displayName: t("profile.displayName"),
        displayNamePlaceholder: t("profile.displayNamePlaceholder"),
        briefingPreview: (name: string) =>
          formatMessage(t.raw("profile.briefingPreview"), { name }),
        baseCurrency: t("profile.baseCurrency"),
        currencyHint: t("profile.currencyHint"),
        timezone: t("profile.timezone"),
        timezoneFootnote: t("profile.timezoneFootnote"),
        preferencesToggle: t("profile.preferencesToggle"),
        preferencesShow: t("profile.preferencesShow"),
        preferencesHide: t("profile.preferencesHide"),
        preferencesHint: t("profile.preferencesHint"),
      },
      focus: {
        title: t("focus.title"),
        options: CAPTAIN_FOCUS_VALUES.map((id) => ({
          id,
          title: t(`focus.options.${id}.title`),
          description: t(`focus.options.${id}.description`),
        })),
      },
      complete: {
        title: t("complete.title"),
        handoffEyebrow: t("complete.handoffEyebrow"),
        handoffTitle: t("complete.handoffTitle"),
        handoffBody: t("complete.handoffBody"),
        showDetails: t("complete.showDetails"),
        hideDetails: t("complete.hideDetails"),
        summary: {
          displayName: t("complete.summary.displayName"),
          baseCurrency: t("complete.summary.baseCurrency"),
          plan: t("complete.summary.plan"),
          focus: t("complete.summary.focus"),
        },
        planLabel: (plan: OnboardingPlanBadge) => t(`complete.plan.${plan}`),
        focusLabel: (focus: CaptainFocus) => t(`complete.focus.${focus}`),
      },
      nav: {
        back: t("nav.back"),
        continue: t("nav.continue"),
        continueToFocus: t("nav.continueToFocus"),
        continueToHousehold: t("nav.continueToHousehold"),
        continueToLaunch: t("nav.continueToLaunch"),
        continueLabel: (
          step: OnboardingStep,
          visibleSteps: readonly OnboardingStep[],
          options?: {
            captainFocus?: CaptainFocus;
          },
        ) => {
          const key = resolveOnboardingContinueLabelKey({
            step,
            visibleSteps,
            captainFocus: options?.captainFocus,
          });
          if (key === "finishSetup") return t("nav.finishSetup");
          if (key === "openDashboard") return t("nav.openDashboard");
          if (key === "continueToFocus") return t("nav.continueToFocus");
          if (key === "continueToHousehold")
            return t("nav.continueToHousehold");
          if (key === "continueToLaunch") return t("nav.continueToLaunch");
          return t("nav.continue");
        },
        settingUp: t("nav.settingUp"),
        openDashboard: t("nav.openDashboard"),
        finishSetup: t("nav.finishSetup"),
        needHelp: t("nav.needHelp"),
        helpDeck: t("nav.helpDeck"),
        exploreFirst: t("nav.exploreFirst"),
        exploreFirstHint: t("nav.exploreFirstHint"),
      },
      errors: {
        completeFailed: t("errors.completeFailed"),
        nameRequired: t("errors.nameRequired"),
      },
    };
  }, [t]);
}
