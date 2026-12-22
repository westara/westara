import { escapeEmailHtml } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import {
  buildFeedbackReceiptCopy,
  buildFeedbackReceiptEmailHtml,
  feedbackReceiptBodyPreview,
  resolveFeedbackReceiptLocale,
} from "@/lib/captain/feedback/feedback-receipt-email-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const ON = {
  de: "Wir melden uns innerhalb von 2 Werktagen.",
  en: "We'll get back to you within 2 working days.",
  ru: "Мы ответим в течение 2 рабочих дней.",
} as const;

const OFF = {
  de: "Danke! Eine Antwort ist nicht geplant. Wenn du doch eine brauchst, schick uns einfach noch einmal Feedback mit der Option ‚Ich möchte eine Antwort‘.",
  en: "Thanks! We don't plan to reply. If you do need an answer, just send feedback again with 'I'd like a reply' switched on.",
  ru: "Спасибо! Ответ не планируется. Если он всё же нужен, отправьте отзыв ещё раз с включённой опцией «Хочу получить ответ».",
} as const;

describe("feedback receipt email", () => {
  it("resolves product locales and falls back to EN", () => {
    expect(resolveFeedbackReceiptLocale("de")).toBe("de");
    expect(resolveFeedbackReceiptLocale("en")).toBe("en");
    expect(resolveFeedbackReceiptLocale("ru")).toBe("ru");
    expect(resolveFeedbackReceiptLocale("fr")).toBe("fr");
    expect(resolveFeedbackReceiptLocale("zh")).toBe("en");
  });

  it("states the reply promise on and the no-reply line off in DE, EN, and RU", () => {
    for (const locale of ["de", "en", "ru"] as const) {
      const on = buildFeedbackReceiptCopy(locale, { replyRequested: true });
      const off = buildFeedbackReceiptCopy(locale, { replyRequested: false });
      expect(on.body).toBe(ON[locale]);
      expect(off.body).toBe(OFF[locale]);
      const onHtml = buildFeedbackReceiptEmailHtml({
        assetOrigin: "https://app.westara.io",
        locale,
        bodyPreview: "Note",
        replyRequested: true,
      });
      const offHtml = buildFeedbackReceiptEmailHtml({
        assetOrigin: "https://app.westara.io",
        locale,
        bodyPreview: "Note",
        replyRequested: false,
      });
      expect(onHtml).toContain(escapeEmailHtml(ON[locale]));
      expect(offHtml).toContain(escapeEmailHtml(OFF[locale]));
      expect(onHtml).not.toContain(escapeEmailHtml(OFF[locale]));
      expect(offHtml).not.toContain(escapeEmailHtml(ON[locale]));
    }
  });

  it("translates the follow-up for the other locales and keeps the service shell", () => {
    for (const locale of CAPTAIN_LOCALES) {
      if (locale === "en" || locale === "de" || locale === "ru") continue;
      const on = buildFeedbackReceiptCopy(locale, { replyRequested: true });
      const off = buildFeedbackReceiptCopy(locale, { replyRequested: false });
      expect(on.body).not.toBe(ON.en);
      expect(off.body).not.toBe(OFF.en);
      expect(on.body).toMatch(/2/);
      expect(off.body.length).toBeGreaterThan(20);
      expect(on.subject).toBe("We received your feedback");
    }
    expect(buildFeedbackReceiptCopy("de").subject).toBe(
      "Wir haben dein Feedback erhalten",
    );
    const ru = buildFeedbackReceiptCopy("ru", { replyRequested: true });
    expect(ru.subject).toBe("Мы получили ваш отзыв");
    expect(ru.headline).toBe("Спасибо, что написали");
    expect(ru.quotedLabel).toBe("Ваша заметка");
  });

  it("renders a branded DE receipt with the quoted note", () => {
    const html = buildFeedbackReceiptEmailHtml({
      assetOrigin: "https://app.westara.io",
      locale: "de",
      bodyPreview: "Die Kacheln sind schief.",
    });
    expect(html).toContain("westara-mark-128");
    expect(html).toContain("Die Kacheln sind schief.");
    expect(html).toContain(buildFeedbackReceiptCopy("de").headline);
    expect(html).toContain("Deine Notiz");
    expect(html).not.toContain("<script");
  });

  it("truncates a long preview", () => {
    const preview = feedbackReceiptBodyPreview("x".repeat(500), 40);
    expect(preview.endsWith("…")).toBe(true);
    expect(preview.length).toBeLessThanOrEqual(40);
  });
});
