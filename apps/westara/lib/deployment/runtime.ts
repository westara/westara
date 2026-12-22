import "server-only";

import { defaultCatalogDisplayPrice } from "@captain/billing-shared/gtm-shared";
import {
  shouldRegisterAppleProvider,
  shouldRegisterGoogleProvider,
} from "@/lib/auth/oauth-providers";
import { isSovereignDonationsAvailable } from "@/lib/billing/config";
import { resolveSaasPublicPriceLabels } from "@/lib/billing/gtm-service";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import { getDeploymentMode } from "@/lib/deployment/mode";
import { deploymentModeLabel } from "@/lib/deployment/mode-shared";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import {
  policyAppleLoginEnabled,
  policyGoogleLoginEnabled,
  policyStripeSubscriptionsEnabled,
  policyTurnstileEnforced,
} from "@/lib/ops/platform-policy";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";
import { isDataExportRestoreOn } from "@/lib/ops/platform-runtime-settings-shared";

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
    turnstileEnforced: policyTurnstileEnforced(),
    donationsEnabled: sovereign && isSovereignDonationsAvailable(),
    subscriptionsEnabled: !sovereign && policyStripeSubscriptionsEnabled(),
    aiEnabledByDefault:
      !sovereign && flagEnabled("AI_ENABLED_BY_DEFAULT", true),
    showSovereignBanner: sovereign,
    showUpgradePrompts: !sovereign,
    dataExportRestoreEnabled: isDataExportRestoreOn(platform.flags),
    /** MCP connector — off unless the env flag says otherwise. */
    mcpConnectorEnabled: isMcpConnectorEnabled(),
    saasPriceLabels,
  };
}
