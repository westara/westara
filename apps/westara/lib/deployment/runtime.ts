import "server-only";

import { defaultCatalogDisplayPrice } from "@captain/billing-shared/gtm-shared";
import {
  shouldRegisterAppleProvider,
  shouldRegisterGoogleProvider,
} from "@/lib/auth/oauth-providers";
import { resolvePasskeysEnabled } from "@/lib/auth/passkey-switch";
import {
  getBtcDonationAddress,
  getLightningDonationUri,
  isSovereignDonationsAvailable,
} from "@/lib/billing/config";
import { resolveSaasPublicPriceLabels } from "@/lib/billing/gtm-service";
import { resolveSelfHostTipAddresses } from "@/lib/captain/feedback/self-host-tips-shared";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import { getDeploymentMode } from "@/lib/deployment/mode";
import { deploymentModeLabel } from "@/lib/deployment/mode-shared";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
import { isResendConfigured } from "@/lib/email/resend-client";
import type { CaptainLocale } from "@/lib/i18n/config";
import {
  policyAppleLoginEnabled,
  policyCalmOnboardingEnabled,
  policyGoogleLoginEnabled,
  policyStripeSubscriptionsEnabled,
  policyTurnstileEnforced,
} from "@/lib/ops/platform-policy";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";
import { resolveDataExportRestoreEnabled } from "@/lib/ops/platform-runtime-settings-shared";

function flagEnabled(name: string, defaultValue = false): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  if (!value) return defaultValue;
  return value === "true" || value === "1" || value === "yes";
}

export type BuildDeploymentRuntimeOptions = {
  /** Locale for GTM offer display strings (defaults to en). */
  locale?: CaptainLocale;
};

/**
 * Deployment runtime for the client provider.
 * SaaS price labels prefer live public GTM offers, then catalog seed.
 */
export async function buildDeploymentRuntime(
  options?: BuildDeploymentRuntimeOptions,
): Promise<DeploymentRuntime> {
  const mode = getDeploymentMode();
  const sovereign = mode === "sovereign";
  const locale = options?.locale === "de" ? "de" : "en";

  const seedLabels = {
    pro: defaultCatalogDisplayPrice("saas_pro", locale),
    family: defaultCatalogDisplayPrice("saas_family", locale),
  };

  // GTM labels and platform policy are independent — load in parallel.
  const [saasPriceLabels, platform] = await Promise.all([
    sovereign
      ? Promise.resolve(seedLabels)
      : resolveSaasPublicPriceLabels(locale).catch(() => seedLabels),
    ensurePlatformRuntimeSettingsLoaded(),
  ]);

  // Prefer async resolve after warm (same as ensure already ran; documents intent).
  const registrationEnabled = await resolveRegistrationEnabled();

  return {
    mode,
    label: deploymentModeLabel(mode),
    registrationEnabled,
    googleLoginEnabled:
      shouldRegisterGoogleProvider() && policyGoogleLoginEnabled(),
    appleLoginEnabled:
      shouldRegisterAppleProvider() && policyAppleLoginEnabled(),
    passkeysEnabled: await resolvePasskeysEnabled(),
    calmOnboardingEnabled: policyCalmOnboardingEnabled(),
    turnstileEnforced: policyTurnstileEnforced(),
    donationsEnabled: sovereign && isSovereignDonationsAvailable(),
    subscriptionsEnabled: !sovereign && policyStripeSubscriptionsEnabled(),
    aiEnabledByDefault: flagEnabled("AI_ENABLED_BY_DEFAULT", !sovereign),
    showSovereignBanner: sovereign,
    showUpgradePrompts: !sovereign,
    dataExportRestoreEnabled: resolveDataExportRestoreEnabled({
      flags: platform.flags,
      deploymentIsSovereign: sovereign,
      envRaw: process.env.DATA_EXPORT_RESTORE_ENABLED,
    }),
    // Sovereign sends no email (no Resend), so no screen may offer a send.
    emailDeliveryConfigured:
      !sovereign &&
      (isResendConfigured() || process.env.NODE_ENV === "development"),
    /** MCP connector — off unless the env flag says otherwise. */
    mcpConnectorEnabled: await isMcpConnectorEnabled(),
    selfHostTips: sovereign
      ? resolveSelfHostTipAddresses({
          btc: getBtcDonationAddress(),
          lightning: getLightningDonationUri(),
        })
      : null,
    saasPriceLabels,
  };
}
