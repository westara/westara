import { describe, expect, it } from "vitest";

import {
  APP_REQUEST_LOCALES,
  type AppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";

import {
  emailNotesConfirmMailCopy,
  emailNotesDraftChromeCopy,
  emailNotesResultCopy,
  emailNotesWelcomeMailCopy,
} from "./email-notes-copy-shared";

describe("email notes copy", () => {
  it("covers every app request locale", () => {
    for (const locale of APP_REQUEST_LOCALES) {
      const mail = emailNotesConfirmMailCopy(locale as AppRequestLocale);
      const result = emailNotesResultCopy(locale as AppRequestLocale);
      expect(mail.subject.length).toBeGreaterThan(5);
      expect(mail.headline.length).toBeGreaterThan(2);
      expect(mail.ctaLabel.length).toBeGreaterThan(2);
      expect(result.confirmTitle.length).toBeGreaterThan(3);
      expect(result.promptCta.length).toBeGreaterThan(2);
      expect(result.pageTitleConfirm.length).toBeGreaterThan(2);
      expect(result.signIn.length).toBeGreaterThan(2);
      const welcome = emailNotesWelcomeMailCopy(locale as AppRequestLocale);
      expect(welcome.subject.length).toBeGreaterThan(4);
      expect(welcome.headline.length).toBeGreaterThan(2);
      expect(welcome.introHtml.toLowerCase()).not.toMatch(/aum|€|eur /);
      expect(welcome.introHtml.toLowerCase()).not.toMatch(
        /household or portfolio amounts|haushalts- oder depotbeträge/,
      );
      const chrome = emailNotesDraftChromeCopy(locale as AppRequestLocale);
      expect(chrome.ctaLabel).toBe(welcome.ctaLabel);
      expect(chrome.unsubHtml).toBe(welcome.unsubHtml);
    }
  });

  it("keeps German formal Sie and no partner language", () => {
    const de = emailNotesConfirmMailCopy("de");
    expect(de.introHtml).toMatch(/Sie/);
    expect(de.introHtml.toLowerCase()).not.toMatch(/partner|werbung/);
    expect(emailNotesResultCopy("de").confirmBody).toMatch(/Profil/);
    expect(emailNotesWelcomeMailCopy("de").introHtml).toMatch(/Sie/);
    const result = emailNotesResultCopy("de");
    expect(result.promptBody).toMatch(/\bSie\b/);
    const prompt = result.unsubPromptBody;
    expect(prompt).toMatch(/^Du erhältst/);
    expect(prompt).toMatch(/Dein Konto/);
    expect(prompt).not.toMatch(/\bSie\b|\bIhr\b|\bIhnen\b/);
    expect(result.unsubBody).toMatch(/^Du erhältst/);
    expect(result.unsubBody).not.toMatch(/\bSie\b|\bIhr\b|\bIhnen\b/);
    expect(result.invalidBody).toMatch(/\bDu\b/);
    expect(result.invalidBody).not.toMatch(/\bSie\b|\bIhr\b|\bIhnen\b/);
  });

  it("keeps Italian formal Lei and avoids the note calque", () => {
    const it = emailNotesConfirmMailCopy("it");
    expect(it.introHtml).toMatch(/Ha chiesto|Confermi|lei/);
    expect(it.subject.toLowerCase()).toContain("novità");
    expect(it.introHtml.toLowerCase()).not.toMatch(/\bnote\b/);
    expect(emailNotesResultCopy("it").confirmBody).toMatch(/Può disattivarle/);
    expect(emailNotesWelcomeMailCopy("it").introHtml).toMatch(/Ha confermato/);
  });
});
