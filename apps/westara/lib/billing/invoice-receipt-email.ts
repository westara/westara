import "server-only";

import type Stripe from "stripe";

import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import { sendCaptainEmail } from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";

import {
  buildInvoiceReceiptEmail,
  invoiceReceiptInputFromStripe,
  invoiceReceiptLocaleFromStripe,
} from "./invoice-receipt-email-shared";

/**
 * Test-mode only. Returns true when this code is allowed to send:
 * the Stripe event must be `livemode === false` and the flag exactly "1".
 * Live invoices are never mailed from here.
 */
export function isInvoiceReceiptSendAllowed(livemode: boolean): boolean {
  return livemode === false && process.env.EMAIL_OWN_INVOICE_TEST === "1";
}

export async function sendInvoiceReceiptEmail(
  invoice: Stripe.Invoice,
  opts: { livemode: boolean },
): Promise<{ sent: boolean; reason?: string }> {
  if (!isInvoiceReceiptSendAllowed(opts.livemode)) {
    return { sent: false, reason: "disabled" };
  }
  const input = invoiceReceiptInputFromStripe(invoice);
  const to = input.customerEmail?.trim().toLowerCase();
  if (!to) return { sent: false, reason: "no_recipient" };

  const locale = invoiceReceiptLocaleFromStripe(invoice);
  const footer = await resolveEmailLegalFooter({ locale });
  const mail = buildInvoiceReceiptEmail({
    appOrigin: resolvePublicEmailAssetOrigin({
      nextAuthUrl: process.env.NEXTAUTH_URL,
      authUrl: process.env.AUTH_URL,
    }),
    locale,
    invoice: input,
    legalFooterHtml: footer.html,
    legalFooterText: footer.text,
  });
  const result = await sendCaptainEmail({
    to,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    actor: { email: to },
  });
  if (!result.ok) {
    logger.warn("billing.invoice_receipt.send_failed", {
      invoiceId: invoice.id,
      error: result.error,
    });
    return { sent: false, reason: "send_failed" };
  }
  return { sent: true };
}
