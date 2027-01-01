"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatAiCreditsResetDate } from "@/lib/captain/ai/ai-monthly-credits-shared";
import {
  isSaasGrokIncludedPlan,
  isSelfHostedGrokContext,
} from "@/lib/captain/integrations/grok-plan-shared";
import {
  XAI_CONSOLE_API_KEYS_URL,
  XAI_CONSOLE_BILLING_URL,
  XAI_CONSOLE_URL,
  type XaiErrorContext,
  type XaiErrorGuidance,
  type XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";
import { aiMonthlyResetAt } from "@/lib/entitlements/catalog-shared";
import { formatMessage } from "@/lib/i18n/message-format";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

const BILLING_HREF = "/settings/billing";
const AI_STATUS_HREF = "/settings/integrations#intelligence";

/** Self-hosted installs have no SaaS billing: never link to it. */
function withoutBillingLinks(
  guidance: XaiErrorGuidance,
  statusLabel: string,
): XaiErrorGuidance {
  if (
    guidance.primaryHref !== BILLING_HREF &&
    guidance.secondaryHref !== BILLING_HREF
  ) {
    return guidance;
  }
  if (guidance.primaryHref === BILLING_HREF) {
    const { secondaryHref, secondaryLabel, ...rest } = guidance;
    return secondaryHref === AI_STATUS_HREF && secondaryLabel
      ? { ...rest, primaryHref: AI_STATUS_HREF, primaryLabel: secondaryLabel }
      : { ...rest, primaryHref: AI_STATUS_HREF, primaryLabel: statusLabel };
  }
  const { secondaryHref: _href, secondaryLabel: _label, ...rest } = guidance;
  return rest;
}

export function useGrokErrorsCopy() {
  const t = useTranslations("grokErrors");
  const formatLocale = useFormatLocale();
  const deploymentMode = useOptionalDeploymentRuntime()?.mode;

  const buildGuidance = useCallback(
    (
      kind: XaiErrorKind,
      captainName: string,
      context: XaiErrorContext,
    ): XaiErrorGuidance => {
      const included =
        context.grokIncludedWithPlan === true ||
        isSaasGrokIncludedPlan(context.planId, context.billingMode);

      switch (kind) {
        case "no_key":
          if (isSelfHostedGrokContext(context.planId, deploymentMode)) {
            return {
              kind,
              title: t("noKey.selfHosted.title"),
              message: formatMessage(t.raw("noKey.selfHosted.message"), {
                captainName,
              }),
              steps: t.raw("noKey.selfHosted.steps") as string[],
              primaryHref: "/settings/integrations#intelligence",
              primaryLabel: t("noKey.selfHosted.primaryLabel"),
            };
          }
          if (included) {
            return {
              kind,
              title: t("noKey.included.title"),
              message: formatMessage(t.raw("noKey.included.message"), {
                captainName,
              }),
              steps: context.platformGrokEnabled
                ? (t.raw("noKey.included.steps") as string[])
                : (t.raw("noKey.included.stepsEarlyAccess") as string[]),
              primaryHref: "/settings/integrations#intelligence",
              primaryLabel: t("noKey.included.primaryLabel"),
              secondaryHref: "/help?q=ai-enable",
              secondaryLabel: t("noKey.included.secondaryLabel"),
            };
          }
          return {
            kind,
            title: t("noKey.free.title"),
            message: formatMessage(t.raw("noKey.free.message"), {
              captainName,
            }),
            steps: t.raw("noKey.free.steps") as string[],
            primaryHref: "/settings/billing",
            primaryLabel: t("noKey.free.primaryLabel"),
            secondaryHref: "/settings/integrations#intelligence",
            secondaryLabel: t("noKey.free.secondaryLabel"),
          };
        case "no_credits":
          if (included && context.platformGrokEnabled) {
            return {
              kind,
              title: t("noCredits.platform.title"),
              message: t("noCredits.platform.message"),
              steps: t.raw("noCredits.platform.steps") as string[],
              primaryHref: "/settings/integrations#intelligence",
              primaryLabel: t("noCredits.platform.primaryLabel"),
              secondaryHref: "/help?q=ai-limits",
              secondaryLabel: t("noCredits.platform.secondaryLabel"),
            };
          }
          if (included) {
            return {
              kind,
              title: t("noCredits.includedPersonal.title"),
              message: t("noCredits.includedPersonal.message"),
              steps: t.raw("noCredits.includedPersonal.steps") as string[],
              primaryHref: "/settings/integrations#intelligence",
              primaryLabel: t("noCredits.includedPersonal.primaryLabel"),
              secondaryHref: XAI_CONSOLE_BILLING_URL,
              secondaryLabel: t("noCredits.includedPersonal.secondaryLabel"),
            };
          }
          return {
            kind,
            title: t("noCredits.standard.title"),
            message: t("noCredits.standard.message"),
            steps: t.raw("noCredits.standard.steps") as string[],
            primaryHref: XAI_CONSOLE_BILLING_URL,
            primaryLabel: t("noCredits.standard.primaryLabel"),
            secondaryHref: "/settings/integrations#intelligence",
            secondaryLabel: t("noCredits.standard.secondaryLabel"),
          };
        case "invalid_key":
          return {
            kind,
            title: t("invalidKey.title"),
            message: t("invalidKey.message"),
            steps: t.raw("invalidKey.steps") as string[],
            primaryHref: XAI_CONSOLE_API_KEYS_URL,
            primaryLabel: t("invalidKey.primaryLabel"),
            secondaryHref: "/settings/integrations#intelligence",
            secondaryLabel: t("invalidKey.secondaryLabel"),
          };
        case "daily_cap":
          return {
            kind,
            title: t("dailyCap.title"),
            message: formatMessage(t.raw("dailyCap.message"), { captainName }),
            steps: t.raw("dailyCap.steps") as string[],
            primaryHref: "/settings/integrations#intelligence",
            primaryLabel: t("dailyCap.primaryLabel"),
          };
        case "monthly_cap":
          return {
            kind,
            title: t("monthlyCap.title"),
            message: formatMessage(t.raw("monthlyCap.message"), {
              captainName,
            }),
            steps: t.raw("monthlyCap.steps") as string[],
            primaryHref: "/settings/billing",
            primaryLabel: t("monthlyCap.primaryLabel"),
            secondaryHref: "/settings/integrations#intelligence",
            secondaryLabel: t("monthlyCap.secondaryLabel"),
          };
        case "monthly_limit":
        case "monthly_limit_household": {
          const key =
            kind === "monthly_limit_household"
              ? "monthlyLimitHousehold"
              : "monthlyLimit";
          return {
            kind,
            title: t(`${key}.title`),
            message: formatMessage(t.raw(`${key}.message`), {
              date: formatAiCreditsResetDate(aiMonthlyResetAt(), formatLocale),
            }),
            steps: [],
            primaryHref: "/settings/integrations#intelligence",
            primaryLabel: t("monthlyCap.secondaryLabel"),
          };
        }
        case "household_required":
          return {
            kind,
            title: t("householdRequired.title"),
            message: formatMessage(t.raw("householdRequired.message"), {
              captainName,
            }),
            steps: t.raw("householdRequired.steps") as string[],
            primaryHref: "/settings/household",
            primaryLabel: t("householdRequired.primaryLabel"),
            secondaryHref: "/help?q=household",
            secondaryLabel: t("householdRequired.secondaryLabel"),
          };
        case "byok_household_scope":
          return {
            kind,
            title: t("byokHouseholdScope.title"),
            message: t("byokHouseholdScope.message"),
            steps: [],
            primaryHref: "/settings/integrations#intelligence",
            primaryLabel: t("byokHouseholdScope.primaryLabel"),
          };
        case "plan_locked":
          return {
            kind,
            title: t("planLocked.title"),
            message: formatMessage(t.raw("planLocked.message"), {
              captainName,
            }),
            steps: t.raw("planLocked.steps") as string[],
            primaryHref: "/settings/billing",
            primaryLabel: t("planLocked.primaryLabel"),
            secondaryHref: "/settings/integrations#intelligence",
            secondaryLabel: t("planLocked.secondaryLabel"),
          };
        case "rate_limit":
          return {
            kind,
            title: t("rateLimit.title"),
            message: t("rateLimit.message"),
            steps: t.raw("rateLimit.steps") as string[],
            primaryHref: "/settings/integrations#intelligence",
            primaryLabel: t("rateLimit.primaryLabel"),
          };
        case "deprecated":
          return {
            kind,
            title: t("deprecated.title"),
            message: t("deprecated.message"),
            steps: t.raw("deprecated.steps") as string[],
            primaryHref: "/settings/integrations#intelligence",
            primaryLabel: t("deprecated.primaryLabel"),
          };
        case "forbidden":
          return {
            kind,
            title: t("forbidden.title"),
            message: t("forbidden.message"),
            steps: t.raw("forbidden.steps") as string[],
            primaryHref: XAI_CONSOLE_BILLING_URL,
            primaryLabel: t("forbidden.primaryLabel"),
            secondaryHref: XAI_CONSOLE_API_KEYS_URL,
            secondaryLabel: t("forbidden.secondaryLabel"),
          };
        default:
          return {
            kind: "unknown",
            title: t("unknown.title"),
            message: t("unknown.message"),
            steps: t.raw("unknown.steps") as string[],
            primaryHref: "/settings/integrations#intelligence",
            primaryLabel: t("unknown.primaryLabel"),
            secondaryHref: XAI_CONSOLE_URL,
            secondaryLabel: t("unknown.secondaryLabel"),
          };
      }
    },
    [t, formatLocale, deploymentMode],
  );

  const getGrokErrorGuidance = useCallback(
    (
      kind: XaiErrorKind,
      captainName = "You",
      context: XaiErrorContext = {},
    ): XaiErrorGuidance => {
      const guidance = buildGuidance(kind, captainName, context);
      if (!isSelfHostedGrokContext(context.planId, deploymentMode)) {
        return guidance;
      }
      return withoutBillingLinks(guidance, t("noKey.selfHosted.primaryLabel"));
    },
    [buildGuidance, deploymentMode, t],
  );

  return useMemo(() => ({ getGrokErrorGuidance }), [getGrokErrorGuidance]);
}

export type GrokErrorsCopy = ReturnType<typeof useGrokErrorsCopy>;
