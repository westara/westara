import "server-only";

import { and, count, desc, inArray } from "drizzle-orm";

import {
  getAppBaseUrl,
  getBtcpayApiKey,
  getBtcpayBaseUrl,
  getBtcpayPeriodDays,
  getBtcpayPlanAmountEuros,
  getBtcpayRenewalLeadDays,
  getBtcpayStoreId,
  getBtcpayWebhookSecret,
  getSaasPriceIds,
  getSaasTrialDays,
  getStripeSecretKey,
  getStripeWebhookSecret,
  isBtcpayConfigured,
  isBtcpayEnabled,
  isDonationBillingEnabled,
  isStripeConfigured,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import {
  readStripeAccountMode,
  StripeModeNotConfiguredError,
} from "@/lib/billing/stripe-mode";
import { withServiceDb } from "@/lib/db";
import {
  billingBtcpayEvents,
  billingBtcpayInvoices,
  billingStripeEvents,
} from "@/lib/db/schema";
import { getDeploymentMode } from "@/lib/deployment/mode";
import type { OpsBillingIntegrationReport } from "@/lib/ops/billing-integration-shared";
import {
  formatOpsBtcpayAmountLabel,
  maskStripePriceId,
} from "@/lib/ops/billing-integration-shared";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";
import {
  buildStripeDashboardSettingsUrl,
  isStripeTestModeFromSecretKey,
  stripeSecretKeyClass,
} from "@/lib/ops/stripe-links-shared";

const STRIPE_WEBHOOK_PATH = "/api/billing/webhooks/stripe";
const BTCPAY_WEBHOOK_PATH = "/api/billing/webhooks/btcpay";

/** Read-only billing integration snapshot for operator verification. */
export async function buildOpsBillingIntegrationReport(opts?: {
  canSwitchStripeMode?: boolean;
}): Promise<OpsBillingIntegrationReport> {
  await ensurePlatformRuntimeSettingsLoaded();
  let stripeAccountMode: "live" | "sandbox" | null = null;
  try {
    stripeAccountMode = readStripeAccountMode();
  } catch (error) {
    if (!(error instanceof StripeModeNotConfiguredError)) throw error;
  }
  const deploymentMode = getDeploymentMode();
  const stripeSecretKey = getStripeSecretKey();
  const stripeSecretClass = stripeSecretKeyClass(stripeSecretKey);
  const stripeTestMode = isStripeTestModeFromSecretKey(stripeSecretKey);
  const saasPrices = getSaasPriceIds();
  const btcpayBaseUrl = getBtcpayBaseUrl();
  const proAmount = getBtcpayPlanAmountEuros("saas_pro");
  const familyAmount = getBtcpayPlanAmountEuros("saas_family");

  const [lastStripeWebhook, lastBtcpayWebhook, openInvoiceRow] =
    await withServiceDb(async (db) => {
      const [stripeRows, btcpayRows, openRows] = await Promise.all([
        db
          .select({
            processedAt: billingStripeEvents.processedAt,
            type: billingStripeEvents.type,
          })
          .from(billingStripeEvents)
          .orderBy(desc(billingStripeEvents.processedAt))
          .limit(1),
        db
          .select({
            processedAt: billingBtcpayEvents.processedAt,
            type: billingBtcpayEvents.type,
          })
          .from(billingBtcpayEvents)
          .orderBy(desc(billingBtcpayEvents.processedAt))
          .limit(1),
        db
          .select({ total: count() })
          .from(billingBtcpayInvoices)
          .where(
            and(
              inArray(billingBtcpayInvoices.status, ["pending", "processing"]),
            ),
          ),
      ]);
      return [stripeRows[0], btcpayRows[0], openRows[0]] as const;
    });

  const dashboardLinks = isStripeConfigured()
    ? [
        {
          label: "Webhooks",
          href: buildStripeDashboardSettingsUrl("webhooks", stripeTestMode),
        },
        {
          label: "API keys",
          href: buildStripeDashboardSettingsUrl("apikeys", stripeTestMode),
        },
        {
          label: "Products",
          href: buildStripeDashboardSettingsUrl("products", stripeTestMode),
        },
        {
          label: "Account settings",
          href: buildStripeDashboardSettingsUrl("settings", stripeTestMode),
        },
      ]
    : [];

  const storeDashboardUrl = btcpayBaseUrl ? `${btcpayBaseUrl}/stores` : null;

  return {
    generatedAt: new Date().toISOString(),
    deploymentMode,
    stripeAccountMode,
    stripeSecretClass,
    canSwitchStripeMode: opts?.canSwitchStripeMode === true,
    stripeConfigured: isStripeConfigured(),
    stripeTestMode,
    subscriptionsEnabled: isSubscriptionBillingEnabled(),
    donationStripeEnabled: isDonationBillingEnabled(),
    webhookSecretConfigured: Boolean(getStripeWebhookSecret()),
    webhookEndpointUrl: `${getAppBaseUrl()}${STRIPE_WEBHOOK_PATH}`,
    saasTrialDays: getSaasTrialDays(),
    saasPrices: [
      {
        label: "Solo (saas_pro)",
        configured: Boolean(saasPrices.pro),
        priceIdMasked: maskStripePriceId(saasPrices.pro),
      },
      {
        label: "Family (saas_family)",
        configured: Boolean(saasPrices.family),
        priceIdMasked: maskStripePriceId(saasPrices.family),
      },
    ],
    donationPrices: [],
    lastWebhookProcessedAt:
      lastStripeWebhook?.processedAt?.toISOString() ?? null,
    lastWebhookEventType: lastStripeWebhook?.type ?? null,
    dashboardLinks,
    btcpay: {
      configured: isBtcpayConfigured(),
      enabled: isBtcpayEnabled(),
      baseUrlConfigured: Boolean(btcpayBaseUrl),
      storeIdConfigured: Boolean(getBtcpayStoreId()),
      apiKeyConfigured: Boolean(getBtcpayApiKey()),
      webhookSecretConfigured: Boolean(getBtcpayWebhookSecret()),
      webhookEndpointUrl: `${getAppBaseUrl()}${BTCPAY_WEBHOOK_PATH}`,
      storeDashboardUrl,
      periodDays: getBtcpayPeriodDays(),
      renewalLeadDays: getBtcpayRenewalLeadDays(),
      amounts: [
        {
          label: "Solo (saas_pro)",
          configured: proAmount != null,
          amountLabel: formatOpsBtcpayAmountLabel(proAmount),
        },
        {
          label: "Family (saas_family)",
          configured: familyAmount != null,
          amountLabel: formatOpsBtcpayAmountLabel(familyAmount),
        },
      ],
      lastWebhookProcessedAt:
        lastBtcpayWebhook?.processedAt?.toISOString() ?? null,
      lastWebhookEventType: lastBtcpayWebhook?.type ?? null,
      openInvoiceCount: Number(openInvoiceRow?.total ?? 0),
    },
  };
}
