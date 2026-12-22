import "server-only";

import { buildSettingsBillingBitcoinHref } from "@captain/billing-shared";
import { and, eq, gte, isNotNull, lte, or, sql } from "drizzle-orm";
import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import {
  btcpayInvoiceRenewalEmailSent,
  createBtcpayRenewalInvoiceForHousehold,
  markBtcpayRenewalEmailSent,
} from "@/lib/billing/btcpay-checkout";
import { buildBtcpayRenewalEmailCopy } from "@/lib/billing/btcpay-renewal-email-shared";
import { btcpayRenewalPeriodWindow } from "@/lib/billing/btcpay-shared";
import {
  getAppBaseUrl,
  getBtcpayRenewalLeadDays,
  isBtcpayConfigured,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { billingBtcpayInvoices } from "@/lib/db/billing-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { households } from "@/lib/db/schema";
import { notDemoHouseholdSql } from "@/lib/demo/not-demo-tenant-sql";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import { sendCaptainEmail } from "@/lib/email/resend-client";
import { resolveUserEmailLocale } from "@/lib/email/user-email-locale";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export type BtcpayRenewalResult = {
  scanned: number;
  invoicesCreated: number;
  invoicesReused: number;
  emailsSent: number;
  emailsSkipped: number;
  errors: number;
};

/**
 * Domain-owned BTCPay renewals: create renewal invoices near period end and
 * email once per open invoice (deduped via metadata.renewal_email_sent_at).
 */
export async function runBtcpayRenewalPass(
  now = new Date(),
): Promise<BtcpayRenewalResult> {
  const result: BtcpayRenewalResult = {
    scanned: 0,
    invoicesCreated: 0,
    invoicesReused: 0,
    emailsSent: 0,
    emailsSkipped: 0,
    errors: 0,
  };

  await ensurePlatformRuntimeSettingsLoaded();

  if (!isSubscriptionBillingEnabled() || !isBtcpayConfigured()) {
    return result;
  }

  const { floor, horizon } = btcpayRenewalPeriodWindow({
    now,
    leadDays: getBtcpayRenewalLeadDays(),
  });

  const candidates = await withServiceDb(async (db) =>
    db
      .select({
        householdId: householdBilling.householdId,
        planId: householdBilling.planId,
        currentPeriodEnd: householdBilling.currentPeriodEnd,
        ownerId: households.ownerId,
        ownerEmail: users.email,
      })
      .from(householdBilling)
      .innerJoin(households, eq(households.id, householdBilling.householdId))
      .leftJoin(users, eq(users.id, households.ownerId))
      .where(
        and(
          eq(householdBilling.paymentMethod, "btcpay"),
          or(
            eq(householdBilling.subscriptionStatus, "active"),
            eq(householdBilling.subscriptionStatus, "past_due"),
          ),
          or(
            eq(householdBilling.planId, "saas_pro"),
            eq(householdBilling.planId, "saas_family"),
          ),
          isNotNull(householdBilling.currentPeriodEnd),
          lte(householdBilling.currentPeriodEnd, horizon),
          gte(householdBilling.currentPeriodEnd, floor),
          notDemoHouseholdSql(sql`${householdBilling.householdId}`),
        ),
      )
      .limit(200),
  );

  result.scanned = candidates.length;
  const baseUrl = getAppBaseUrl();

  for (const row of candidates) {
    if (row.planId !== "saas_pro" && row.planId !== "saas_family") continue;
    if (!row.ownerId) {
      result.errors += 1;
      continue;
    }

    try {
      const checkout = await createBtcpayRenewalInvoiceForHousehold({
        householdId: row.householdId,
        ownerUserId: row.ownerId,
        planId: row.planId,
      });
      if (checkout.reused) result.invoicesReused += 1;
      else result.invoicesCreated += 1;

      const [invoiceMeta] = await withServiceDb(async (db) =>
        db
          .select({ metadata: billingBtcpayInvoices.metadata })
          .from(billingBtcpayInvoices)
          .where(eq(billingBtcpayInvoices.btcpayInvoiceId, checkout.invoiceId))
          .limit(1),
      );

      if (btcpayInvoiceRenewalEmailSent(invoiceMeta?.metadata)) {
        result.emailsSkipped += 1;
        continue;
      }

      const email = row.ownerEmail?.trim();
      if (!email) {
        result.emailsSkipped += 1;
        continue;
      }

      const periodLabel = row.currentPeriodEnd
        ? row.currentPeriodEnd.toISOString().slice(0, 10)
        : "soon";
      // The household owner receives the mail, so it follows the owner's language.
      const locale = await resolveUserEmailLocale(row.ownerId);
      const footer = await resolveEmailLegalFooter({ locale });
      const copy = buildBtcpayRenewalEmailCopy({
        assetOrigin: resolvePublicEmailAssetOrigin({
          nextAuthUrl: process.env.NEXTAUTH_URL,
          authUrl: process.env.AUTH_URL,
        }),
        periodLabel,
        invoiceUrl: `${baseUrl}${buildSettingsBillingBitcoinHref(checkout.invoiceId)}`,
        hostedInvoiceUrl: checkout.url,
        billingUrl: `${baseUrl}/settings/billing`,
        legalFooterHtml: footer.html,
        locale,
      });
      const mail = await sendCaptainEmail({
        to: email,
        subject: copy.subject,
        text: copy.text,
        html: copy.html,
        actor: {
          userId: row.ownerId,
          householdId: row.householdId,
          email,
        },
      });
      if (mail.ok) {
        await markBtcpayRenewalEmailSent(checkout.invoiceId);
        result.emailsSent += 1;
      }

      logger.info("btcpay.renewal.invoice_ready", {
        householdId: row.householdId,
        planId: row.planId,
        invoiceId: checkout.invoiceId,
        reused: checkout.reused,
      });
    } catch (error) {
      result.errors += 1;
      logger.error("btcpay.renewal.failed", {
        householdId: row.householdId,
        error: error instanceof Error ? error.message : "unknown",
      });
    }
  }

  return result;
}
