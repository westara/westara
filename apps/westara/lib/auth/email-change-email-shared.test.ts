import { describe, expect, it } from "vitest";

import {
  buildEmailChangeNotice,
  emailChangeLinkCopy,
} from "@/lib/auth/email-change-email-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const NEW = "new.person@example.com";

describe.each(CAPTAIN_LOCALES)("email change letters (%s)", (locale) => {
  const link = emailChangeLinkCopy(locale, NEW);
  const notice = buildEmailChangeNotice({
    locale,
    newEmail: NEW,
    timeLabel: "28 December 2026, 06:30",
    securityUrl: "https://app.example/settings/security",
    assetOrigin: "https://app.example",
    greetingName: "Kim",
  });

  it("the link letter names only the new address", () => {
    expect(link.introText).toContain(NEW);
    expect(link.introHtml).toContain(NEW);
    for (const text of Object.values(link)) {
      expect(text.trim()).not.toBe("");
      expect(text).not.toMatch(/\{\w+\}/);
    }
    // A code would be read as a sign-in code.
    expect(link.subject).not.toMatch(/\d/);
  });

  it("the notice says what, when and where to stop it", () => {
    for (const body of [notice.text, notice.html]) {
      expect(body).toContain(NEW);
      expect(body).toContain("06:30");
      expect(body).toContain("https://app.example/settings/security");
      expect(body).toContain("Kim");
      expect(body).not.toMatch(/\{\w+\}/);
    }
    expect(notice.subject.trim()).not.toBe("");
  });

  it("keeps markup in an address from becoming HTML", () => {
    const odd = `"<img src=x>"@example.com`;
    const html = [
      emailChangeLinkCopy(locale, odd).introHtml,
      buildEmailChangeNotice({
        locale,
        newEmail: odd,
        timeLabel: "now",
        securityUrl: "https://app.example/settings/security",
        assetOrigin: "https://app.example",
        greetingName: "<b>Kim</b>",
      }).html,
    ].join("");
    expect(html).not.toContain("<img src=x>");
    expect(html).not.toContain("<b>Kim</b>");
  });
});
