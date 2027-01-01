import { WESTARA_EMAIL_LAYOUT } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import {
  applyAuthMailAddress,
  authEmailGreeting,
  authExistingAccountEmailCopy,
  authMagicLinkEmailCopy,
  authVerifyEmailCopy,
  buildAuthCtaButtonHtml,
  buildAuthEmailHtml,
  buildAuthEmailText,
  captainMailGreetingName,
} from "@/lib/auth/auth-email-copy-shared";
import { emailCodeCopy } from "@/lib/auth/email-code-copy-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";
import { APP_REQUEST_LOCALES } from "@/lib/i18n/app-request-locale-shared";

describe("auth email copy", () => {
  it("covers every app request locale for verify + magic link + existing account", () => {
    for (const locale of APP_REQUEST_LOCALES) {
      const verify = authVerifyEmailCopy(locale as AppRequestLocale);
      const magic = authMagicLinkEmailCopy(locale as AppRequestLocale);
      const existing = authExistingAccountEmailCopy(locale as AppRequestLocale);
      expect(verify.subject.length).toBeGreaterThan(5);
      expect(verify.headline.length).toBeGreaterThan(2);
      expect(verify.ctaLabel.length).toBeGreaterThan(2);
      expect(verify.introHtml).toContain("{email}");
      expect(verify.ignoreHtml.length).toBeGreaterThan(8);
      expect(verify.expiresHtml).not.toMatch(/ignore|ignor/i);
      expect(magic.subject.length).toBeGreaterThan(5);
      expect(magic.headline.length).toBeGreaterThan(2);
      expect(magic.ctaLabel.length).toBeGreaterThan(2);
      expect(existing.subject.length).toBeGreaterThan(5);
      expect(existing.headline.length).toBeGreaterThan(2);
      expect(existing.ctaLabel.length).toBeGreaterThan(2);
      expect(existing.introHtml.toLowerCase()).not.toMatch(/verify email/);
    }
  });

  it("localizes Spanish verify subject and escapes CTA HTML", () => {
    const copy = authVerifyEmailCopy("es");
    expect(copy.subject.toLowerCase()).toMatch(/confirm|correo|westara/);
    const html = buildAuthEmailHtml({
      assetOrigin: "https://app.example",
      headline: copy.headline,
      greeting: authEmailGreeting("es", "Mario <b>"),
      introHtml: applyAuthMailAddress(copy.introHtml, "a<b>@x.test", "html"),
      ctaHtml: buildAuthCtaButtonHtml(
        "https://app.example/verify?a=1&b=2",
        "Verify <script>",
      ),
      expiresHtml: copy.expiresHtml,
      ignoreHtml: copy.ignoreHtml,
    });
    expect(html).toContain("https://app.example/verify?a=1&amp;b=2");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("a&lt;b&gt;@x.test");
    expect(html).toContain("Hola Mario &lt;b&gt;,");
    expect(html).toContain("text-align:left");
    expect(html).toContain(WESTARA_EMAIL_LAYOUT.cta);
    expect(html).toContain("westara-mark-128");
    expect(html).toContain(copy.headline);
    expect(html).toContain(copy.ignoreHtml);
  });

  it("states the real 24-hour sign-in link, once, and to ignore it", () => {
    const de = authMagicLinkEmailCopy("de");
    expect(de.subject).toBe("Dein Anmeldelink für Westara");
    expect(de.ctaLabel).toBe("Jetzt anmelden");
    expect(de.expiresHtml).toMatch(/24 Stunden/);
    expect(de.expiresHtml).toMatch(/einmal/);
    expect(de.ignoreHtml).toMatch(/nicht angefordert/i);
    expect(de.introHtml).toContain("{email}");

    const en = authMagicLinkEmailCopy("en");
    expect(en.subject).toBe("Your Westara sign-in link");
    expect(en.ctaLabel).toBe("Sign in now");
    expect(en.expiresHtml).toMatch(/24 hours/);
    expect(en.expiresHtml).toMatch(/only once/);
    expect(en.ignoreHtml).toMatch(/ignore this email/);

    for (const locale of APP_REQUEST_LOCALES) {
      const copy = authMagicLinkEmailCopy(locale as AppRequestLocale);
      const text = [
        copy.subject,
        copy.headline,
        copy.introHtml,
        copy.ctaLabel,
        copy.expiresHtml,
        copy.ignoreHtml,
      ].join(" ");
      expect(text).not.toMatch(/magic link/i);
      expect(text).not.toMatch(/15 minute/i);
    }
  });

  // One letter per purpose, in every language, and none asks for more than a click.
  it("writes three different letters", () => {
    for (const locale of APP_REQUEST_LOCALES) {
      const signUp = authMagicLinkEmailCopy(locale, "sign-up");
      const signIn = authMagicLinkEmailCopy(locale, "sign-in");
      const setPassword = authMagicLinkEmailCopy(locale, "set-password");
      expect(signUp.subject, locale).not.toBe(signIn.subject);
      expect(signUp.ctaLabel, locale).not.toBe(signIn.ctaLabel);
      expect(signUp.introHtml, locale).toContain("{email}");
      expect(setPassword.introHtml, locale).toContain(signIn.introHtml);
      expect(setPassword.introHtml.length, locale).toBeGreaterThan(
        signIn.introHtml.length,
      );
    }
  });

  it("localizes German existing-account notice", () => {
    const copy = authExistingAccountEmailCopy("de");
    expect(copy.subject).toMatch(/Westara-Konto/i);
    expect(copy.ctaLabel).toBe("Anmelden");
    expect(copy.introHtml).toMatch(/melde dich/i);
  });

  it("builds a plain-text alternative with the confirm URL", () => {
    const text = buildAuthEmailText({
      intro: "Confirm your email.",
      verifyUrl: "https://app.westara.io/verify-email?email=a%40b.co&token=abc",
      ctaLabel: "Verify email",
      expires: "This link expires in 24 hours.",
      legalFooterText: "Westara",
    });
    expect(text).toContain("Confirm your email.");
    expect(text).toContain(
      "Verify email: https://app.westara.io/verify-email?email=a%40b.co&token=abc",
    );
    expect(text).toContain("Westara");
  });

  it("greets with a stored name and skips an email-derived label", () => {
    expect(
      captainMailGreetingName({ displayName: " Mario ", name: "Other" }),
    ).toBe("Mario");
    expect(captainMailGreetingName({ displayName: " ", name: "Ada" })).toBe(
      "Ada",
    );
    expect(captainMailGreetingName({ displayName: "", name: "  " })).toBe(null);
    expect(authEmailGreeting("de", "Mario")).toBe("Hallo Mario,");
    expect(authEmailGreeting("en", "  ")).toBe("");
    expect(applyAuthMailAddress("Confirm {email}.", "a&b@x.test", "html")).toBe(
      "Confirm a&amp;b@x.test.",
    );
    expect(applyAuthMailAddress("Confirm {email}.", "a&b@x.test", "text")).toBe(
      "Confirm a&b@x.test.",
    );
  });

  it("puts the code beside the button in every locale, never in the preview", () => {
    for (const locale of APP_REQUEST_LOCALES) {
      const code = { ...emailCodeCopy(locale), code: "482913" };
      const letter = authMagicLinkEmailCopy(locale);
      expect(letter.subject).not.toContain("482913");
      expect(code.note).toContain("10");
      expect(code.note).toContain("Westara");

      const text = buildAuthEmailText({
        intro: "Hi",
        verifyUrl: "https://app.example.com/auth/confirm?token=x",
        ctaLabel: letter.ctaLabel,
        expires: letter.expiresHtml,
        code,
      });
      expect(text).toContain(`${code.intro}\n482913\n${code.note}`);

      const html = buildAuthEmailHtml({
        assetOrigin: "https://app.example.com",
        introHtml: letter.introHtml,
        ctaHtml: "<b>button</b>",
        expiresHtml: letter.expiresHtml,
        ignoreHtml: letter.ignoreHtml,
        code,
      });
      // Two short lines of small print, not three paragraphs.
      expect(html).toContain(`${letter.expiresHtml} ${letter.ignoreHtml}`);
      expect(html.split(letter.ignoreHtml)).toHaveLength(2);
      // The first text of a letter is what the inbox shows as preview.
      const plain = html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, "");
      expect(plain.match(/482913/g)).toHaveLength(1);
      expect(html.indexOf("482")).toBeGreaterThan(html.indexOf("button</b>"));
    }
  });
});
