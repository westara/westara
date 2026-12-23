import { westaraEmailColors } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import { APP_REQUEST_LOCALES } from "@/lib/i18n/app-request-locale-shared";

import {
  EMAIL_PREVIEW_FAMILIES,
  EMAIL_PREVIEW_INBOX_CHROME,
  EMAIL_PREVIEW_INBOX_IFRAME_PX,
  EMAIL_PREVIEW_TEMPLATES,
  EMAIL_PREVIEW_WIDTH_PX,
  emailPreviewTemplatesForFamily,
  renderEmailPreview,
  resolveEmailPreviewTemplateId,
  wrapEmailPreviewDocument,
} from "./email-preview-catalog-shared";

const ORIGIN = "https://app.westara.io";

describe("email preview catalog", () => {
  it("covers every family and lists lockup vs gap templates", () => {
    const ids = EMAIL_PREVIEW_TEMPLATES.map((item) => item.id);
    expect(ids).toEqual([
      "auth-verify",
      "auth-magic-link",
      "auth-existing-account",
      "household-invite",
      "account-delete-self",
      "account-delete-ops",
      "account-delete-household",
      "account-delete-disband",
      "account-delete-member",
      "feedback-receipt",
      "feedback-reply",
      "feedback-staff-alert",
      "contact-confirmation",
      "contact-reply",
      "contact-staff-alert",
      "radar-alerts",
      "contract-notice",
      "btcpay-renewal",
      "invoice-receipt",
      "welcome-e0",
      "notes-welcome",
    ]);
    expect(EMAIL_PREVIEW_FAMILIES.map((item) => item.id)).toEqual([
      "auth",
      "invite",
      "account",
      "feedback",
      "alerts",
      "billing",
      "notes",
    ]);
    expect(emailPreviewTemplatesForFamily("auth")).toHaveLength(3);
    expect(
      EMAIL_PREVIEW_TEMPLATES.filter((item) => item.lockup).map(
        (item) => item.id,
      ),
    ).toEqual([
      "auth-verify",
      "auth-magic-link",
      "auth-existing-account",
      "household-invite",
      "account-delete-self",
      "account-delete-ops",
      "account-delete-household",
      "account-delete-disband",
      "account-delete-member",
      "feedback-receipt",
      "feedback-reply",
      "feedback-staff-alert",
      "contact-confirmation",
      "contact-reply",
      "contact-staff-alert",
      "radar-alerts",
      "contract-notice",
      "btcpay-renewal",
      "invoice-receipt",
      "welcome-e0",
      "notes-welcome",
    ]);
  });

  it("renders branded auth mail with the lockup and CTA", () => {
    const rendered = renderEmailPreview({
      templateId: "auth-verify",
      locale: "de",
      assetOrigin: ORIGIN,
    });
    expect(rendered?.subject).toMatch(/Westara/i);
    expect(rendered?.lockup).toBe(true);
    expect(rendered?.locale).toBe("de");
    expect(rendered?.html).toContain("westara-mark-128");
    expect(rendered?.html).toContain(westaraEmailColors().light.cta);
    expect(rendered?.html).toContain("/verify-email?");
  });

  it("covers every funnel locale for verify + magic link + existing account", () => {
    for (const locale of APP_REQUEST_LOCALES) {
      const verify = renderEmailPreview({
        templateId: "auth-verify",
        locale,
        assetOrigin: ORIGIN,
      });
      const magic = renderEmailPreview({
        templateId: "auth-magic-link",
        locale,
        assetOrigin: ORIGIN,
      });
      const existing = renderEmailPreview({
        templateId: "auth-existing-account",
        locale,
        assetOrigin: ORIGIN,
      });
      expect(verify?.subject.length).toBeGreaterThan(5);
      expect(magic?.subject.length).toBeGreaterThan(5);
      expect(existing?.subject.length).toBeGreaterThan(5);
      expect(verify?.html).toContain("westara-mark-128");
      expect(magic?.html).toContain("westara-mark-128");
      expect(existing?.html).toContain("westara-mark-128");
      expect(existing?.html).toContain("/login?");
    }
  });

  it("renders the website contact confirmation in German du", () => {
    const rendered = renderEmailPreview({
      templateId: "contact-confirmation",
      locale: "de",
      assetOrigin: ORIGIN,
    });
    expect(rendered?.subject).toBe("Wir haben deine Nachricht erhalten");
    expect(rendered?.html).toContain("westara-mark-128");
    expect(rendered?.html).toContain("Deine Nachricht");
    expect(rendered?.locale).toBe("de");
    const reply = renderEmailPreview({
      templateId: "contact-reply",
      locale: "de",
      assetOrigin: ORIGIN,
    });
    expect(reply?.subject).toBe("Re: deine Nachricht an Westara");
    expect(reply?.html).toContain("Hallo Alex");
    const alert = renderEmailPreview({
      templateId: "contact-staff-alert",
      assetOrigin: ORIGIN,
    });
    expect(alert?.subject).toBe("Website contact · Bug");
    expect(alert?.html).toContain("/ops/contact?id=");
  });

  it("renders feedback receipt with quoted original and lockup", () => {
    const rendered = renderEmailPreview({
      templateId: "feedback-receipt",
      locale: "de",
      assetOrigin: ORIGIN,
    });
    expect(rendered?.subject).toBe("Wir haben dein Feedback erhalten");
    expect(rendered?.html).toContain("westara-mark-128");
    expect(rendered?.html).toContain("Deine Notiz");
    expect(rendered?.locale).toBe("de");
  });

  it("renders feedback reply with quoted original and lockup", () => {
    const rendered = renderEmailPreview({
      templateId: "feedback-reply",
      locale: "en",
      variant: "looking_into",
      assetOrigin: ORIGIN,
    });
    expect(rendered?.subject).toBe("Re: Your Westara feedback");
    expect(rendered?.html).toContain("westara-mark-128");
    expect(rendered?.html).toContain("blockquote");
    expect(rendered?.html).toContain("/budget");
    expect(rendered?.variant).toBe("looking_into");
  });

  it("renders radar alerts on the lockup with a gold CTA", () => {
    const alerts = renderEmailPreview({
      templateId: "radar-alerts",
      assetOrigin: ORIGIN,
    });
    expect(alerts?.lockup).toBe(true);
    expect(alerts?.subject).toBe("2 Westara alerts triggered");
    expect(alerts?.text).toContain("AAPL");
    expect(alerts?.html).toContain("westara-mark-128");
    expect(alerts?.html).toContain(westaraEmailColors().light.cta);
    expect(alerts?.html).toContain("/radar");
  });

  it("renders account-delete receipts on the lockup", () => {
    const selfDe = renderEmailPreview({
      templateId: "account-delete-self",
      locale: "de",
      assetOrigin: ORIGIN,
    });
    expect(selfDe?.lockup).toBe(true);
    expect(selfDe?.locale).toBe("de");
    expect(selfDe?.subject).toBe("Dein Westara-Konto wurde gelöscht");
    expect(selfDe?.html).toContain("westara-mark-128");
    expect(selfDe?.html).toContain(westaraEmailColors().light.cta);
    expect(selfDe?.html).toContain("/sign-up");
    expect(selfDe?.text).toContain("Family-Tarif");

    const member = renderEmailPreview({
      templateId: "account-delete-member",
      locale: "en",
      assetOrigin: ORIGIN,
    });
    expect(member?.subject).toBe("A Westara household you shared was closed");
    expect(member?.html).toContain("/login");
    expect(member?.html).toContain("Beispiel");

    const disband = renderEmailPreview({
      templateId: "account-delete-disband",
      locale: "en",
      assetOrigin: ORIGIN,
    });
    expect(disband?.html).toContain("you closed the household Beispiel");
    expect(disband?.html).toContain("/login");
    expect(disband?.html).not.toContain("closed by Westara");
  });

  it("renders notes welcome from SSOT copy on the lockup", () => {
    const rendered = renderEmailPreview({
      templateId: "notes-welcome",
      locale: "en",
      assetOrigin: ORIGIN,
    });
    expect(rendered?.lockup).toBe(true);
    expect(rendered?.locale).toBe("en");
    expect(rendered?.subject).toBe("Notes from Westara");
    expect(rendered?.html).toContain("You&#39;re on the list");
    expect(rendered?.html).toContain("westara-mark-128");
    expect(rendered?.html).toContain(westaraEmailColors().light.cta);
    expect(rendered?.html).toContain("/bridge");
    expect(rendered?.html).toContain("/notes/unsubscribe?");
    expect(rendered?.html.toLowerCase()).not.toContain(
      "household or portfolio amounts",
    );

    const de = renderEmailPreview({
      templateId: "notes-welcome",
      locale: "de",
      assetOrigin: ORIGIN,
    });
    expect(de?.subject).toBe("Notizen von Westara");
    expect(de?.html).toContain("Sie sind dabei");
  });

  it("renders bitcoin renewal on the lockup with a gold CTA", () => {
    const renewal = renderEmailPreview({
      templateId: "btcpay-renewal",
      assetOrigin: ORIGIN,
    });
    expect(renewal?.lockup).toBe(true);
    expect(renewal?.subject).toMatch(/Bitcoin/i);
    expect(renewal?.html).toContain("Pay with Bitcoin");
    expect(renewal?.html).toContain("westara-mark-128");
    expect(renewal?.html).toContain(westaraEmailColors().light.cta);
  });

  // Colours live in the palette only. A mail with its own hex would keep the
  // old look after a palette change.
  it("every mail in every language uses palette colours only", () => {
    const { light, dark } = westaraEmailColors();
    const allowed = new Set([...Object.values(light), ...Object.values(dark)]);
    for (const template of EMAIL_PREVIEW_TEMPLATES) {
      const locales = "locales" in template ? template.locales : [undefined];
      for (const locale of locales) {
        const html = renderEmailPreview({
          templateId: template.id,
          locale,
          assetOrigin: ORIGIN,
        })?.html;
        expect(html, template.id).toBeTruthy();
        const colors = html?.match(/#[0-9A-Fa-f]{6}\b|rgba?\([^)]*\)/g) ?? [];
        const stray = [...new Set(colors)].filter((c) => !allowed.has(c));
        expect(stray, `${template.id} ${locale}`).toEqual([]);
      }
    }
  });

  it("rejects unknown templates and falls back to verify", () => {
    expect(
      renderEmailPreview({ templateId: "nope", assetOrigin: ORIGIN }),
    ).toBe(null);
    expect(resolveEmailPreviewTemplateId("nope")).toBe("auth-verify");
  });

  it("appends a legal footer when provided", () => {
    const rendered = renderEmailPreview({
      templateId: "auth-verify",
      assetOrigin: ORIGIN,
      legalFooterHtml: "<p>Nina Beispiel und Max Beispiel GbR</p>",
    });
    expect(rendered?.html).toContain("Nina Beispiel und Max Beispiel GbR");
  });

  it("wraps preview HTML in a light inbox document", () => {
    const doc = wrapEmailPreviewDocument("<p>Hi</p>");
    expect(doc).toContain("<!DOCTYPE html>");
    expect(doc).toContain(EMAIL_PREVIEW_INBOX_CHROME);
    expect(doc).toContain("padding:16px 12px");
    expect(doc).toContain("<p>Hi</p>");
  });

  it("adds iPhone safe-area padding in phone wrap", () => {
    const doc = wrapEmailPreviewDocument("<p>Hi</p>", { width: "phone" });
    expect(doc).toContain("padding:22% 3.5% 10%");
  });

  it("keeps inbox wider than phone and a shorter inbox iframe", () => {
    expect(EMAIL_PREVIEW_WIDTH_PX.inbox).toBeGreaterThan(
      EMAIL_PREVIEW_WIDTH_PX.phone,
    );
    expect(EMAIL_PREVIEW_INBOX_IFRAME_PX).toBe(560);
  });
});
