import "server-only";

import { isValidBrevoApiKey } from "@/lib/email/email-lanes-shared";
import { isDemoTenantEmail } from "@/lib/ops/fixture-tenant-shared";

/**
 * Brevo config leftover. No sends, no HTTP. SSOT: docs/email.md
 */

export type BrevoEnvSlice = {
  BREVO_API_KEY?: string | undefined;
  BREVO_MARKETING_FROM?: string | undefined;
};

export type BrevoConfig = {
  configured: boolean;
  marketingFrom: string | null;
};

export function isBrevoConfigured(
  env: BrevoEnvSlice = process.env as BrevoEnvSlice,
): boolean {
  return isValidBrevoApiKey(env.BREVO_API_KEY);
}

/** Demo logins are not notes recipients. Historical name. No HTTP. */
export function isBrevoSyncEmail(email: string | null | undefined): boolean {
  return !isDemoTenantEmail(email);
}

export function getBrevoConfig(
  env: BrevoEnvSlice = process.env as BrevoEnvSlice,
): BrevoConfig {
  const marketingFrom = env.BREVO_MARKETING_FROM?.trim() || null;
  return {
    configured: isValidBrevoApiKey(env.BREVO_API_KEY),
    marketingFrom,
  };
}
