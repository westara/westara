import "server-only";

import { collectSaaSEmailDeliveryEnvIssues } from "@/lib/auth/email-provider-shared";
import { isPlatformGrokEnabled } from "@/lib/captain/integrations/grok-platform-shared";
import { isInternalCronEnabled } from "@/lib/cron/internal-loop";
import {
  databaseUrlIssueMessage,
  diagnoseDatabaseUrlEnv,
  normalizeDatabaseUrl,
} from "@/lib/db/connection-string-shared";
import { getDeploymentMode } from "@/lib/deployment/mode";

/** Production env sanity — call from health check and server boot paths. */

export type EnvCheck = {
  ok: boolean;
  warnings: string[];
  errors: string[];
  deploymentMode?: string;
};

export function checkProductionEnv(): EnvCheck {
  const warnings: string[] = [];
  const errors: string[] = [];
  const isProd = process.env.NODE_ENV === "production";

  // Shape + role checks (no secrets). Catches KEY= paste, invalid URL, owner role.
  const dbDiag = diagnoseDatabaseUrlEnv(process.env.DATABASE_URL);
  if (!dbDiag.ok) {
    errors.push(databaseUrlIssueMessage(dbDiag.issue));
  }

  if (!process.env.NEXTAUTH_SECRET && !process.env.AUTH_SECRET) {
    errors.push("NEXTAUTH_SECRET or AUTH_SECRET is required");
  }

  const authSecretValue =
    process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET ?? "";
  if (isProd && authSecretValue.length > 0 && authSecretValue.length < 32) {
    errors.push("NEXTAUTH_SECRET must be at least 32 characters in production");
  }

  if (isProd) {
    if (process.env.E2E_SKIP_RATE_LIMITS === "true") {
      errors.push("E2E_SKIP_RATE_LIMITS must not be enabled in production");
    }
    if (!process.env.CRON_SECRET) {
      errors.push("CRON_SECRET is required in production");
    }
    if (!process.env.NEXTAUTH_URL && !process.env.AUTH_URL) {
      errors.push("NEXTAUTH_URL or AUTH_URL is required in production");
    }
    const authUrl = process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "";
    if (authUrl.startsWith("http://") && process.env.VERCEL) {
      warnings.push(
        "NEXTAUTH_URL/AUTH_URL uses http:// on Vercel — set https://app.westara.io (proxy session reads depend on secure cookie names)",
      );
    }
    const registration = process.env.ALLOW_REGISTRATION?.trim().toLowerCase();
    if (registration === "true" || registration === "1") {
      warnings.push("ALLOW_REGISTRATION is enabled in production");
    }
    const sovereignRegistration =
      process.env.REGISTRATION_ENABLED?.trim().toLowerCase();
    if (
      getDeploymentMode() === "sovereign" &&
      (sovereignRegistration === "true" || sovereignRegistration === "1")
    ) {
      warnings.push("REGISTRATION_ENABLED is open on a sovereign install");
    }
    const dbUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
    if (
      (dbDiag.ok
        ? dbDiag.role === "captain_app"
        : dbUrl.includes("captain_app")) &&
      !process.env.DATABASE_SERVICE_URL &&
      !process.env.DATABASE_URL_UNPOOLED
    ) {
      warnings.push(
        "DATABASE_URL uses captain_app but no DATABASE_SERVICE_URL / DATABASE_URL_UNPOOLED for global writes",
      );
    }
    if (!process.env.INTEGRATION_SECRETS_KEY?.trim()) {
      warnings.push(
        "INTEGRATION_SECRETS_KEY unset — integration API keys stored in plaintext",
      );
    }
    if (!process.env.BOOK_SECRETS_KEY?.trim()) {
      warnings.push(
        "BOOK_SECRETS_KEY unset — leftover book IBANs, Inhaber names, notes, and payee stay plaintext (not INTEGRATION_SECRETS_KEY)",
      );
    }
    if (!process.env.DATABASE_URL_UNPOOLED?.trim()) {
      warnings.push(
        "DATABASE_URL_UNPOOLED unset — migrations and owner-role writes will be unavailable",
      );
    }

    if (
      getDeploymentMode() === "sovereign" &&
      !isInternalCronEnabled(process.env)
    ) {
      warnings.push(
        "INTERNAL_CRON_ENABLED is off — prices, alerts and clean-ups only run if your own scheduler calls the cron jobs",
      );
    }

    if (getDeploymentMode() === "saas") {
      if (
        !process.env.SENTRY_DSN?.trim() &&
        !process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()
      ) {
        warnings.push(
          "SENTRY_DSN / NEXT_PUBLIC_SENTRY_DSN unset — production errors only in Vercel logs",
        );
      }
      const emailEnv = collectSaaSEmailDeliveryEnvIssues({
        resendApiKey: process.env.RESEND_API_KEY,
        emailFrom: process.env.EMAIL_FROM,
      });
      warnings.push(...emailEnv.warnings);
      errors.push(...emailEnv.errors);

      if (
        process.env.OPS_ENABLED?.trim() === "true" &&
        !process.env.OPS_IP_ALLOWLIST?.trim()
      ) {
        warnings.push(
          "OPS_ENABLED=true but OPS_IP_ALLOWLIST unset — /ops and /api/ops return 404 in production until the allowlist is set",
        );
      }

      if (isPlatformGrokEnabled() && !process.env.XAI_API_KEY?.trim()) {
        warnings.push(
          "XAI_API_KEY unset — included-plan Grok will fail until a platform key is configured",
        );
      }
      if (!process.env.LOGO_DEV_SECRET_KEY?.trim()) {
        warnings.push(
          "LOGO_DEV_SECRET_KEY unset — booking logos stay on the category icon",
        );
      } else if (!process.env.LOGO_DEV_PUBLISHABLE_KEY?.trim()) {
        warnings.push(
          "LOGO_DEV_PUBLISHABLE_KEY unset — fetching a domain cannot use the image URL",
        );
      } else if (!process.env.LOGO_DEV_TRANSACTION_KEY?.trim()) {
        warnings.push(
          "LOGO_DEV_TRANSACTION_KEY unset — a card slip keeps the category icon until the Transaction beta key is set",
        );
      }

      const turnstileSecret = process.env.TURNSTILE_SECRET?.trim();
      const turnstileSiteKey =
        process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
      if (!turnstileSecret || !turnstileSiteKey) {
        warnings.push(
          "Turnstile unset (TURNSTILE_SECRET / NEXT_PUBLIC_TURNSTILE_SITE_KEY) — auth forms lack bot protection",
        );
      } else if (!process.env.TURNSTILE_HOSTNAMES?.trim()) {
        warnings.push(
          "TURNSTILE_HOSTNAMES unset — siteverify falls back to NEXTAUTH_URL / app.westara.io defaults",
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    warnings,
    errors,
    deploymentMode: getDeploymentMode(),
  };
}
