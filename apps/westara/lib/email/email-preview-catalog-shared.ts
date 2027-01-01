/**
 * Fixture catalog for transactional email previews (Brand Lab + Ops Mail).
 * Renders the same builders the send paths use — never Resend.
 */

import {
  assertEmailAssetOrigin,
  SITE_PALETTES,
  WESTARA_EMAIL_PALETTE,
} from "@captain/brand-shared";

import {
  applyAuthMailAddress,
  authEmailGreeting,
  authExistingAccountEmailCopy,
  authMagicLinkEmailCopy,
  authVerifyEmailCopy,
  buildAuthCtaButtonHtml,
  buildAuthEmailHtml,
} from "@/lib/auth/auth-email-copy-shared";
import { emailCodeCopy } from "@/lib/auth/email-code-copy-shared";
import { buildLoginWithEmailUrl } from "@/lib/auth/email-verification-shared";
import { householdInviteRoleLabel } from "@/lib/auth/household-invite-email-copy-shared";
import {
  buildHouseholdInviteEmailHtml,
  buildHouseholdInviteEmailSubject,
  buildHouseholdInviteUrl,
} from "@/lib/auth/household-invite-email-shared";
import { buildBtcpayRenewalEmailCopy } from "@/lib/billing/btcpay-renewal-email-shared";
import { buildInvoiceReceiptEmail } from "@/lib/billing/invoice-receipt-email-shared";
import { buildAlertEmailCopy } from "@/lib/captain/alerts/alert-email-shared";
import { buildNotesUnsubscribeUrl } from "@/lib/captain/comms/email-notes-consent-shared";
import { emailNotesWelcomeMailCopy } from "@/lib/captain/comms/email-notes-copy-shared";
import { buildWelcomeE0Email } from "@/lib/captain/comms/welcome-email-shared";
import {
  buildContactConfirmationEmail,
  buildContactReplyEmail,
  buildContactStaffAlertEmail,
} from "@/lib/captain/contact/contact-inquiry-email-shared";
import {
  type ContactLocale,
  resolveContactLocale,
} from "@/lib/captain/contact/contact-inquiry-shared";
import { buildContractNoticeEmailCopy } from "@/lib/captain/contracts/contracts-notice-email-shared";
import {
  buildFeedbackReceiptCopy,
  buildFeedbackReceiptEmailHtml,
} from "@/lib/captain/feedback/feedback-receipt-email-shared";
import {
  type AccountDeleteEmailKind,
  accountDeleteLoginRemains,
  buildAccountDeleteEmail,
  resolveAccountDeleteEmailLocale,
} from "@/lib/captain/profile/account-delete-email-shared";
import {
  APP_REQUEST_LOCALES,
  type AppRequestLocale,
  isAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";
import {
  assembleFeedbackReplyBody,
  buildFeedbackReplyAppendix,
  buildFeedbackReplyEmailHtml,
  buildFeedbackReplyMessage,
  buildFeedbackReplySubject,
  type FeedbackReplyLocale,
  type FeedbackReplyTemplateId,
} from "@/lib/ops/feedback-ops-care-shared";
import { buildFeedbackStaffAlertEmail } from "@/lib/ops/feedback-staff-alert-email-shared";

export const EMAIL_PREVIEW_FAMILIES = [
  { id: "auth", title: "Auth" },
  { id: "invite", title: "Household" },
  { id: "account", title: "Account" },
  { id: "feedback", title: "Feedback" },
  { id: "alerts", title: "Alerts" },
  { id: "billing", title: "Billing" },
  { id: "notes", title: "Notes" },
] as const;

export type EmailPreviewFamilyId =
  (typeof EMAIL_PREVIEW_FAMILIES)[number]["id"];

export const EMAIL_PREVIEW_WIDTHS = ["inbox", "phone"] as const;

export type EmailPreviewWidth = (typeof EMAIL_PREVIEW_WIDTHS)[number];

export const EMAIL_PREVIEW_WIDTH_PX: Record<EmailPreviewWidth, number> = {
  inbox: 600,
  phone: 360,
};

/** Inbox iframe height. Phone viewport height lives on `.email-preview-iphone`. */
export const EMAIL_PREVIEW_INBOX_IFRAME_PX = 560;

export const EMAIL_PREVIEW_FEEDBACK_VARIANTS = [
  { id: "looking_into", title: "Looking into" },
  { id: "shipped", title: "Shipped" },
  { id: "not_planned", title: "Not planned" },
] as const satisfies readonly {
  id: FeedbackReplyTemplateId;
  title: string;
}[];

export const EMAIL_PREVIEW_TEMPLATES = [
  {
    id: "auth-verify",
    family: "auth",
    lockup: true,
    title: "Verify email",
    description: "Sign-up confirmation · 11 funnel locales",
    locales: APP_REQUEST_LOCALES,
  },
  {
    id: "auth-magic-link",
    family: "auth",
    lockup: true,
    title: "Magic link",
    description: "Email sign-in · 11 funnel locales",
    locales: APP_REQUEST_LOCALES,
  },
  {
    id: "auth-existing-account",
    family: "auth",
    lockup: true,
    title: "Existing account",
    description:
      "Sign-up with an address that already has an account · 11 funnel locales",
    locales: APP_REQUEST_LOCALES,
  },
  {
    id: "household-invite",
    family: "invite",
    lockup: true,
    title: "Household invite",
    description: "Join a household as a member · 11 funnel locales",
    locales: APP_REQUEST_LOCALES,
  },
  {
    id: "account-delete-self",
    family: "account",
    lockup: true,
    title: "Account deleted",
    description: "Self-service full wipe receipt",
    locales: ["en", "de"] as const,
  },
  {
    id: "account-delete-ops",
    family: "account",
    lockup: true,
    title: "Ops closed account",
    description: "Operator deleted the owner login",
    locales: ["en", "de"] as const,
  },
  {
    id: "account-delete-household",
    family: "account",
    lockup: true,
    title: "Ops closed household",
    description: "Household gone · owner login remains",
    locales: ["en", "de"] as const,
  },
  {
    id: "account-delete-disband",
    family: "account",
    lockup: true,
    title: "Owner disbanded household",
    description: "Self-service Haushalt danger · login remains",
    locales: ["en", "de"] as const,
  },
  {
    id: "account-delete-member",
    family: "account",
    lockup: true,
    title: "Household member notice",
    description: "Shared household closed · member login remains",
    locales: ["en", "de"] as const,
  },
  {
    id: "feedback-receipt",
    family: "feedback",
    lockup: true,
    title: "Feedback receipt",
    description: "Confirmation to the tenant after submit",
    locales: ["en", "de"] as const,
  },
  {
    id: "feedback-reply",
    family: "feedback",
    lockup: true,
    title: "Feedback reply",
    description: "Ops care templates with quoted original",
    locales: ["en", "de"] as const,
    variants: EMAIL_PREVIEW_FEEDBACK_VARIANTS,
  },
  {
    id: "feedback-staff-alert",
    family: "feedback",
    lockup: true,
    title: "Ops feedback alert",
    description: "Opt-in ping to a staff login address",
  },
  {
    id: "contact-confirmation",
    family: "feedback",
    lockup: true,
    title: "Website contact confirmation",
    description: "Receipt to the visitor after the public form",
    locales: ["en", "de", "ru"] as const,
  },
  {
    id: "contact-reply",
    family: "feedback",
    lockup: true,
    title: "Website contact reply",
    description: "Ops reply from Westara Support, with the original quoted",
    locales: ["en", "de", "ru"] as const,
  },
  {
    id: "contact-staff-alert",
    family: "feedback",
    lockup: true,
    title: "Website contact alert",
    description: "Ping to support@ and opted-in staff",
  },
  {
    id: "radar-alerts",
    family: "alerts",
    lockup: true,
    title: "Radar alerts",
    description: "Triggered price and AUM digest · 11 funnel locales",
    locales: APP_REQUEST_LOCALES,
  },
  {
    id: "contract-notice",
    family: "alerts",
    lockup: true,
    title: "Contract notice-by",
    description: "Notice-by reminder, next 14 days · 11 funnel locales",
    locales: APP_REQUEST_LOCALES,
  },
  {
    id: "btcpay-renewal",
    family: "billing",
    lockup: true,
    title: "Bitcoin renewal",
    description: "BTCPay invoice reminder · 11 funnel locales",
    locales: APP_REQUEST_LOCALES,
  },
  {
    id: "invoice-receipt",
    family: "billing",
    lockup: true,
    title: "Invoice receipt",
    description: "Own receipt for a paid Stripe invoice (test mode only)",
    locales: APP_REQUEST_LOCALES,
  },
  {
    id: "welcome-e0",
    family: "account",
    lockup: true,
    title: "Welcome (E0)",
    description: "First letter after the address is confirmed",
    locales: APP_REQUEST_LOCALES,
  },
  {
    id: "notes-welcome",
    family: "notes",
    lockup: true,
    title: "Notes confirmed",
    description: "You're on the list · 11 funnel locales",
    locales: APP_REQUEST_LOCALES,
  },
] as const;

export type EmailPreviewTemplate = (typeof EMAIL_PREVIEW_TEMPLATES)[number];
export type EmailPreviewTemplateId = EmailPreviewTemplate["id"];

export type EmailPreviewRender = {
  templateId: EmailPreviewTemplateId;
  subject: string;
  html: string;
  text?: string;
  lockup: boolean;
  locale: string | null;
  variant: string | null;
};

const PREVIEW_TOKEN = "preview";
const PREVIEW_EMAIL = "preview@westara.io";
const PREVIEW_DELETED_AT = new Date("2026-08-19T08:00:00.000Z");
const PREVIEW_HOUSEHOLD = "Beispiel";

const ACCOUNT_DELETE_PREVIEW_KIND: Record<
  | "account-delete-self"
  | "account-delete-ops"
  | "account-delete-household"
  | "account-delete-disband"
  | "account-delete-member",
  AccountDeleteEmailKind
> = {
  "account-delete-self": "self_account",
  "account-delete-ops": "ops_account",
  "account-delete-household": "ops_household",
  "account-delete-disband": "self_household",
  "account-delete-member": "member_household",
};

function resolvePreviewOrigin(assetOrigin: string): string {
  return assertEmailAssetOrigin(assetOrigin);
}

function resolveContactPreviewLocale(raw: string | undefined): ContactLocale {
  return resolveContactLocale(raw);
}

function resolveAuthLocale(raw: string | undefined): AppRequestLocale {
  return isAppRequestLocale(raw) ? raw : "en";
}

function resolveFeedbackLocale(raw: string | undefined): FeedbackReplyLocale {
  return raw === "de" ? "de" : "en";
}

function resolveFeedbackVariant(
  raw: string | undefined,
): FeedbackReplyTemplateId {
  if (raw === "shipped" || raw === "not_planned" || raw === "looking_into") {
    return raw;
  }
  return "looking_into";
}

export function emailPreviewTemplateById(
  id: string,
): EmailPreviewTemplate | undefined {
  return EMAIL_PREVIEW_TEMPLATES.find((item) => item.id === id);
}

export function emailPreviewTemplatesForFamily(
  family: EmailPreviewFamilyId | "all",
): readonly EmailPreviewTemplate[] {
  if (family === "all") return EMAIL_PREVIEW_TEMPLATES;
  return EMAIL_PREVIEW_TEMPLATES.filter((item) => item.family === family);
}

export function resolveEmailPreviewTemplateId(
  raw: string | null | undefined,
): EmailPreviewTemplateId {
  return (
    emailPreviewTemplateById(raw ?? "")?.id ?? EMAIL_PREVIEW_TEMPLATES[0].id
  );
}

export function renderEmailPreview(input: {
  templateId: string;
  locale?: string;
  variant?: string;
  assetOrigin: string;
  legalFooterHtml?: string;
}): EmailPreviewRender | null {
  const template = emailPreviewTemplateById(input.templateId);
  if (!template) return null;

  const origin = resolvePreviewOrigin(input.assetOrigin);
  const legalFooterHtml = input.legalFooterHtml;

  if (template.id === "auth-verify") {
    const locale = resolveAuthLocale(input.locale);
    const copy = authVerifyEmailCopy(locale);
    const href = `${origin}/verify-email?email=${encodeURIComponent(PREVIEW_EMAIL)}&token=${PREVIEW_TOKEN}`;
    return {
      templateId: template.id,
      subject: copy.subject,
      html: buildAuthEmailHtml({
        assetOrigin: origin,
        headline: copy.headline,
        greeting: authEmailGreeting(locale, "Max"),
        introHtml: applyAuthMailAddress(copy.introHtml, PREVIEW_EMAIL, "html"),
        ctaHtml: buildAuthCtaButtonHtml(href, copy.ctaLabel),
        expiresHtml: copy.expiresHtml,
        ignoreHtml: copy.ignoreHtml,
        legalFooterHtml,
      }),
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "auth-magic-link") {
    const locale = resolveAuthLocale(input.locale);
    const copy = authMagicLinkEmailCopy(locale);
    const href = `${origin}/api/auth/callback/email?token=${PREVIEW_TOKEN}`;
    return {
      templateId: template.id,
      subject: copy.subject,
      html: buildAuthEmailHtml({
        assetOrigin: origin,
        headline: copy.headline,
        greeting: authEmailGreeting(locale, "Max"),
        introHtml: applyAuthMailAddress(copy.introHtml, PREVIEW_EMAIL, "html"),
        ctaHtml: buildAuthCtaButtonHtml(href, copy.ctaLabel),
        code: { ...emailCodeCopy(locale), code: "123456" },
        expiresHtml: copy.expiresHtml,
        ignoreHtml: copy.ignoreHtml,
        legalFooterHtml,
      }),
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "auth-existing-account") {
    const locale = resolveAuthLocale(input.locale);
    const copy = authExistingAccountEmailCopy(locale);
    const href = buildLoginWithEmailUrl(origin, PREVIEW_EMAIL);
    return {
      templateId: template.id,
      subject: copy.subject,
      html: buildAuthEmailHtml({
        assetOrigin: origin,
        headline: copy.headline,
        introHtml: copy.introHtml,
        ctaHtml: buildAuthCtaButtonHtml(href, copy.ctaLabel),
        expiresHtml: copy.expiresHtml,
        legalFooterHtml,
      }),
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "household-invite") {
    const locale = resolveAuthLocale(input.locale);
    const inviteUrl = buildHouseholdInviteUrl(origin, PREVIEW_TOKEN);
    return {
      templateId: template.id,
      subject: buildHouseholdInviteEmailSubject("Beispiel", locale),
      html: buildHouseholdInviteEmailHtml({
        assetOrigin: origin,
        inviteUrl,
        householdName: "Beispiel",
        inviterName: "Max",
        roleLabel: householdInviteRoleLabel(locale, "member"),
        legalFooterHtml,
        locale,
      }),
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "feedback-receipt") {
    const locale = resolveFeedbackLocale(input.locale);
    return {
      templateId: template.id,
      subject: buildFeedbackReceiptCopy(locale).subject,
      html: buildFeedbackReceiptEmailHtml({
        assetOrigin: origin,
        locale,
        bodyPreview:
          locale === "de"
            ? "Die Prognose im Budget wirkt nach dem Import falsch."
            : "The budget forecast looks wrong after import.",
        legalFooterHtml,
      }),
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "feedback-reply") {
    const locale = resolveFeedbackLocale(input.locale);
    const variant = resolveFeedbackVariant(input.variant);
    const bodyText = assembleFeedbackReplyBody(
      buildFeedbackReplyMessage({ locale, template: variant }),
      buildFeedbackReplyAppendix({
        userMessage:
          locale === "de"
            ? "Die Prognose im Budget wirkt nach dem Import falsch."
            : "The budget forecast looks wrong after import.",
        pageUrl: "/budget",
        supportRequestId: "fb_preview",
        locale,
      }),
    );
    return {
      templateId: template.id,
      subject: buildFeedbackReplySubject(locale),
      html: buildFeedbackReplyEmailHtml({
        assetOrigin: origin,
        bodyText,
        legalFooterHtml,
      }),
      lockup: true,
      locale,
      variant,
    };
  }

  if (
    template.id === "account-delete-self" ||
    template.id === "account-delete-ops" ||
    template.id === "account-delete-household" ||
    template.id === "account-delete-disband" ||
    template.id === "account-delete-member"
  ) {
    const locale = resolveAccountDeleteEmailLocale(input.locale);
    const kind = ACCOUNT_DELETE_PREVIEW_KIND[template.id];
    const loginRemains = accountDeleteLoginRemains(kind);
    const mail = buildAccountDeleteEmail({
      kind,
      locale,
      email: PREVIEW_EMAIL,
      deletedAt: PREVIEW_DELETED_AT,
      householdName: PREVIEW_HOUSEHOLD,
      ctaUrl: loginRemains ? `${origin}/login` : `${origin}/sign-up`,
      assetOrigin: origin,
      registrationEnabled: true,
      legalFooterHtml,
    });
    return {
      templateId: template.id,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "feedback-staff-alert") {
    const mail = buildFeedbackStaffAlertEmail({
      assetOrigin: origin,
      topic: "budget",
      sentiment: "🙁",
      body: "The budget forecast looks wrong after import.",
      pageUrl: "/budget",
      hasScreenshot: false,
      feedbackId: "11111111-2222-4333-8444-555555555555",
      legalFooterHtml,
    });
    return {
      templateId: template.id,
      subject: mail?.subject ?? "New feedback",
      html: mail?.html ?? "",
      text: mail?.text,
      lockup: true,
      locale: null,
      variant: null,
    };
  }

  if (template.id === "contact-confirmation") {
    const locale = resolveContactPreviewLocale(input.locale);
    const mail = buildContactConfirmationEmail({
      assetOrigin: origin,
      locale,
      message:
        locale === "de"
          ? "Die Prognose im Budget wirkt nach dem Import falsch."
          : locale === "ru"
            ? "Прогноз в бюджете после импорта выглядит неверно."
            : "The budget forecast looks wrong after import.",
      legalFooterHtml,
    });
    return {
      templateId: template.id,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "contact-reply") {
    const locale = resolveContactPreviewLocale(input.locale);
    const mail = buildContactReplyEmail({
      assetOrigin: origin,
      locale,
      name: "Alex",
      reply:
        locale === "de"
          ? "Danke für deine Nachricht. Wir schauen uns den Import an."
          : locale === "ru"
            ? "Спасибо за сообщение. Мы посмотрим импорт."
            : "Thank you for the note. We are looking at the import.",
      original: "The budget forecast looks wrong after import.",
      legalFooterHtml,
    });
    return {
      templateId: template.id,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "contact-staff-alert") {
    const mail = buildContactStaffAlertEmail({
      assetOrigin: origin,
      inquiryId: "11111111-2222-4333-8444-555555555555",
      name: "Alex",
      email: PREVIEW_EMAIL,
      topic: "bug",
      where: "import",
      plan: "solo",
      locale: "en",
      message: "The budget forecast looks wrong after import.",
      hasScreenshot: false,
      legalFooterHtml,
    });
    return {
      templateId: template.id,
      subject: mail?.subject ?? "Website contact",
      html: mail?.html ?? "",
      text: mail?.text,
      lockup: true,
      locale: null,
      variant: null,
    };
  }

  if (template.id === "radar-alerts") {
    const copy = buildAlertEmailCopy({
      triggered: [
        {
          symbol: "AAPL",
          alertType: "price_above",
          threshold: 200,
          observed: 214.5,
        },
        {
          symbol: "BTC",
          alertType: "price_below",
          threshold: 90_000,
          observed: 87_420,
        },
      ],
      assetOrigin: origin,
      radarUrl: `${origin}/radar`,
      legalFooterHtml,
      locale: resolveAuthLocale(input.locale),
    });
    return {
      templateId: template.id,
      subject: copy.subject,
      html: copy.html,
      text: copy.text,
      lockup: true,
      locale: resolveAuthLocale(input.locale),
      variant: null,
    };
  }

  if (template.id === "notes-welcome") {
    const locale = resolveAuthLocale(input.locale);
    const copy = emailNotesWelcomeMailCopy(locale);
    const openUrl = `${origin}/bridge`;
    const unsubUrl = buildNotesUnsubscribeUrl(origin, PREVIEW_TOKEN);
    return {
      templateId: template.id,
      subject: copy.subject,
      html: buildAuthEmailHtml({
        assetOrigin: origin,
        headline: copy.headline,
        introHtml: copy.introHtml,
        ctaHtml: buildAuthCtaButtonHtml(openUrl, copy.ctaLabel),
        expiresHtml: `<a href="${unsubUrl}">${copy.unsubHtml}</a>`,
        legalFooterHtml,
      }),
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "btcpay-renewal") {
    const renewal = buildBtcpayRenewalEmailCopy({
      assetOrigin: origin,
      periodLabel: "2026-09-01",
      invoiceUrl: `${origin}/settings/billing/bitcoin?invoice=preview`,
      billingUrl: `${origin}/settings/billing`,
      legalFooterHtml,
      locale: resolveAuthLocale(input.locale),
    });
    return {
      templateId: template.id,
      subject: renewal.subject,
      html: renewal.html,
      text: renewal.text,
      lockup: true,
      locale: resolveAuthLocale(input.locale),
      variant: null,
    };
  }

  if (template.id === "contract-notice") {
    const locale = resolveAuthLocale(input.locale);
    const copy = buildContractNoticeEmailCopy({
      names: ["Strom · Stadtwerke", "Handyvertrag"],
      contractsUrl: `${origin}/budget/contracts`,
      assetOrigin: origin,
      legalFooterHtml,
      locale,
    });
    return {
      templateId: template.id,
      subject: copy.subject,
      html: copy.html,
      text: copy.text,
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "welcome-e0") {
    const locale = resolveAuthLocale(input.locale);
    const mail = buildWelcomeE0Email({
      appOrigin: origin,
      locale,
      name: "Max",
      trial: true,
      legalFooterHtml,
    });
    return {
      templateId: template.id,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      lockup: true,
      locale,
      variant: null,
    };
  }

  if (template.id === "invoice-receipt") {
    const locale = resolveAuthLocale(input.locale);
    const mail = buildInvoiceReceiptEmail({
      appOrigin: origin,
      locale,
      invoice: {
        number: "WST-2026-0001",
        created: Date.UTC(2026, 9, 16, 9, 0) / 1000,
        periodStart: Date.UTC(2026, 9, 16, 9, 0) / 1000,
        periodEnd: Date.UTC(2026, 10, 15, 9, 0) / 1000,
        amountPaid: 1299,
        currency: "eur",
        hostedInvoiceUrl: "https://invoice.stripe.com/i/preview",
        invoicePdfUrl: "https://pay.stripe.com/invoice/preview/pdf",
        customerEmail: PREVIEW_EMAIL,
        customerName: "Max",
      },
      legalFooterHtml,
    });
    return {
      templateId: template.id,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      lockup: true,
      locale,
      variant: null,
    };
  }

  return null;
}

/** Inbox chrome around the mail canvas — one step darker so the card reads. */
export const EMAIL_PREVIEW_INBOX_CHROME =
  SITE_PALETTES[WESTARA_EMAIL_PALETTE].light.canvasDeep;

/**
 * Phone iframe padding — percent of the screen so the white card clears
 * the overlaid iPhone 16 Pro island (top) and home indicator (bottom).
 */
const EMAIL_PREVIEW_PHONE_BODY_PAD = "22% 3.5% 10%";

/** Full HTML document for iframe `srcDoc` — light inbox plate, no scripts. */
export function wrapEmailPreviewDocument(
  html: string,
  opts?: { width?: EmailPreviewWidth },
): string {
  const phone = opts?.width === "phone";
  const padding = phone ? EMAIL_PREVIEW_PHONE_BODY_PAD : "16px 12px";
  const chrome = `<style>html,body{margin:0;background:${EMAIL_PREVIEW_INBOX_CHROME};}body{padding:${padding};}</style>`;
  // The shared layout returns a full document — inject the chrome, don't nest.
  if (/^\s*<!DOCTYPE html>/i.test(html) && html.includes("</head>")) {
    return html.replace("</head>", `${chrome}</head>`);
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>html,body{margin:0;background:${EMAIL_PREVIEW_INBOX_CHROME};}body{padding:${padding};}</style></head><body>${html}</body></html>`;
}
