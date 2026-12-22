/**
 * Transport helpers for billing checkout/portal routes.
 * Preserves domain error *codes* in `error` (client matches these strings)
 * and always attaches requestId; unknown failures go through mapApiError → Sentry.
 */

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { DonationError } from "@/lib/billing/donations";
import { BillingModeError } from "@/lib/billing/mode";
import { PortalSessionError } from "@/lib/billing/portal-session";
import { StripeModeNotLoadedError } from "@/lib/billing/stripe-mode";
import {
  StripeModeConfigError,
  StripeModeNotConfiguredError,
} from "@/lib/billing/stripe-mode-shared";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

const FORBIDDEN_SUBSCRIPTION_ERRORS = new Set([
  "OWNER_REQUIRED",
  "SAAS_HOUSEHOLD_REQUIRED",
  "INVALID_PLAN_CHANGE",
  "BTCPAY_STRIPE_SUBSCRIPTION_ACTIVE",
  "BTCPAY_PAYMENT_METHOD_REQUIRED",
  "DEMO_BILLING_BLOCKED",
]);

const SERVICE_UNAVAILABLE_SUBSCRIPTION_ERRORS = new Set([
  "SUBSCRIPTION_PRICE_NOT_CONFIGURED",
  "YEARLY_PRICE_NOT_CONFIGURED",
  "SUBSCRIPTION_SYNC_FAILED",
  "SUBSCRIPTION_TRIAL_NOT_ENDED",
  "CHECKOUT_TRIAL_PERIOD_DAYS_MISMATCH",
  "CHECKOUT_TRIAL_SESSION_MISMATCH",
  "BTCPAY_AMOUNT_NOT_CONFIGURED",
  "BTCPAY_CREATE_INVOICE_FAILED",
  "BTCPAY_AUTH_FAILED",
  "BTCPAY_CHECKOUT_LINK_MISSING",
  "PORTAL_NOT_CONFIGURED",
  "PORTAL_UNAVAILABLE",
]);

export type BillingRouteErrorContext = {
  requestId: string;
  userId: string;
  route: string;
  fallbackMessage: string;
};

function statusForBillingModeError(error: BillingModeError): number {
  if (
    error.message === "STRIPE_NOT_CONFIGURED" ||
    error.message === "BTCPAY_NOT_CONFIGURED"
  ) {
    return 503;
  }
  return 403;
}

function statusForSubscriptionError(code: string): number {
  if (FORBIDDEN_SUBSCRIPTION_ERRORS.has(code)) return 403;
  if (SERVICE_UNAVAILABLE_SUBSCRIPTION_ERRORS.has(code)) return 503;
  if (code === "PORTAL_NO_CUSTOMER" || code === "PORTAL_CUSTOMER_MISSING") {
    return 400;
  }
  return 400;
}

function statusForDonationError(code: string): number {
  if (code === "OWNER_REQUIRED" || code === "DEMO_BILLING_BLOCKED") return 403;
  if (
    code === "DONATION_PRICE_NOT_CONFIGURED" ||
    code === "PORTAL_NOT_CONFIGURED" ||
    code === "PORTAL_UNAVAILABLE"
  ) {
    return 503;
  }
  return 400;
}

function stripeSetupCode(error: unknown): string | null {
  if (error instanceof StripeModeNotConfiguredError) {
    return "STRIPE_MODE_NOT_CONFIGURED";
  }
  if (error instanceof StripeModeConfigError) return "STRIPE_MODE_KEYS_MISSING";
  if (error instanceof StripeModeNotLoadedError)
    return "STRIPE_MODE_NOT_LOADED";
  return null;
}

function portalSessionJson(
  error: PortalSessionError,
  ctx: BillingRouteErrorContext,
) {
  if (error.code === "PORTAL_UNAVAILABLE") {
    logger.error(`${ctx.route}.failed`, {
      requestId: ctx.requestId,
      userId: ctx.userId,
      route: ctx.route,
      code: error.code,
    });
    reportException(error.cause ?? error, {
      requestId: ctx.requestId,
      route: ctx.route,
      userId: ctx.userId,
      tags: { code: error.code, event: `${ctx.route}.failed` },
    });
  }
  const status =
    error.code === "PORTAL_CUSTOMER_MISSING"
      ? 400
      : error.code === "PORTAL_NOT_CONFIGURED" ||
          error.code === "PORTAL_UNAVAILABLE"
        ? 503
        : 400;
  return jsonApiError(
    { error: error.code, code: error.code, requestId: ctx.requestId },
    status,
  );
}

function stripeSetupJson(code: string, ctx: BillingRouteErrorContext) {
  return jsonApiError(
    {
      error: code,
      code,
      requestId: ctx.requestId,
    },
    503,
  );
}

/** Subscription checkout + customer portal. */
export function mapBillingSubscriptionRouteError(
  error: unknown,
  ctx: BillingRouteErrorContext,
) {
  const setupCode = stripeSetupCode(error);
  if (setupCode) return stripeSetupJson(setupCode, ctx);
  if (error instanceof PortalSessionError) return portalSessionJson(error, ctx);
  if (error instanceof BillingModeError) {
    const code = error.message;
    return jsonApiError(
      { error: code, code, requestId: ctx.requestId },
      statusForBillingModeError(error),
    );
  }
  if (error instanceof SubscriptionError) {
    const code = error.message;
    return jsonApiError(
      { error: code, code, requestId: ctx.requestId },
      statusForSubscriptionError(code),
    );
  }
  return mapApiError(error, {
    route: ctx.route,
    userId: ctx.userId,
    requestId: ctx.requestId,
    fallbackMessage: ctx.fallbackMessage,
  });
}

/** One-off donation checkout. */
export function mapBillingDonationRouteError(
  error: unknown,
  ctx: BillingRouteErrorContext,
) {
  const setupCode = stripeSetupCode(error);
  if (setupCode) return stripeSetupJson(setupCode, ctx);
  if (error instanceof PortalSessionError) return portalSessionJson(error, ctx);
  if (error instanceof BillingModeError) {
    const code = error.message;
    const status = code === "STRIPE_NOT_CONFIGURED" ? 503 : 403;
    return jsonApiError(
      { error: code, code, requestId: ctx.requestId },
      status,
    );
  }
  if (error instanceof DonationError) {
    const code = error.message;
    return jsonApiError(
      { error: code, code, requestId: ctx.requestId },
      statusForDonationError(code),
    );
  }
  return mapApiError(error, {
    route: ctx.route,
    userId: ctx.userId,
    requestId: ctx.requestId,
    fallbackMessage: ctx.fallbackMessage,
  });
}
