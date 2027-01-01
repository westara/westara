import { describe, expect, it } from "vitest";

import { FUNNEL_TRIAL_DAYS } from "@/lib/analytics/funnel-shared";
import { APP_REQUEST_LOCALES } from "@/lib/i18n/app-request-locale-shared";

import {
  buildWelcomeE0Email,
  welcomeE0AccountsUrl,
  welcomeE0Copy,
} from "./welcome-email-shared";

const ORIGIN = "https://app.westara.io";

describe("E0 welcome mail", () => {
  it("uses the approved DE subject, headline and single CTA", () => {
    const mail = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "de",
      name: "Max",
      trial: true,
    });
    expect(mail.subject).toBe(
      "Willkommen bei Westara – so siehst du, wo du stehst",
    );
    expect(mail.html).toContain("Willkommen bei Westara");
    expect(mail.html).toContain("Hallo Max,");
    expect(mail.html).toContain("Erstes Konto anlegen</a>");
    expect(mail.html.match(/class="wst-cta"/g)?.length).toBe(1);
    expect(mail.html).toContain(`href="${ORIGIN}/accounts"`);
    expect(mail.html).toContain("Dein Vermögen auf einen Blick");
    expect(welcomeE0AccountsUrl(`${ORIGIN}/`)).toBe(`${ORIGIN}/accounts`);
  });

  it("shows the trial line only on trial, with FUNNEL_TRIAL_DAYS", () => {
    const on = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "de",
      trial: true,
    });
    const off = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "de",
      trial: false,
    });
    expect(on.html).toContain(
      `${FUNNEL_TRIAL_DAYS} Tage Solo, keine Zahlungsdaten`,
    );
    expect(on.text).toContain(
      "Danach geht es automatisch mit Kostenlos weiter",
    );
    expect(on.html.indexOf("Deine Testphase:")).toBeLessThan(
      on.html.indexOf("Erstes Konto anlegen</a>"),
    );
    expect(off.html).not.toContain("Testphase");
    expect(off.text).not.toContain("Testphase");
  });

  it("EN never uses the DE tier name and FR has its own copy", () => {
    const en = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "en",
      trial: true,
    });
    expect(en.html).not.toContain("Kostenlos");
    expect(en.html).toContain("on Free");
    expect(welcomeE0Copy("fr").subject).not.toEqual(
      welcomeE0Copy("en").subject,
    );
  });

  it("escapes the name and greets without a name", () => {
    const mail = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "de",
      name: "<b>x</b>",
      trial: false,
    });
    expect(mail.html).toContain("Hallo &lt;b&gt;x&lt;/b&gt;,");
    const anon = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "de",
      trial: false,
    });
    expect(anon.text.startsWith("Hallo,")).toBe(true);
  });

  it("plain text carries the steps, CTA url and legal footer", () => {
    const mail = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "de",
      trial: false,
      legalFooterText: "Legal footer",
    });
    expect(mail.text).toContain("1. Erstes Konto anlegen.");
    expect(mail.text).toContain("3. Alles auf einen Blick.");
    expect(mail.text).toContain(`Erstes Konto anlegen: ${ORIGIN}/accounts`);
    expect(mail.text.trim().endsWith("Legal footer")).toBe(true);
  });

  it("closes with the reason line and no storage or encryption claim", () => {
    for (const locale of APP_REQUEST_LOCALES) {
      const mail = buildWelcomeE0Email({
        appOrigin: ORIGIN,
        locale,
        trial: true,
      });
      const { reason } = welcomeE0Copy(locale);
      expect(mail.text.endsWith(`\n\n${reason}`)).toBe(true);
      expect(mail.html).not.toContain(`${reason}<br`);
      for (const body of [mail.html, mail.text]) {
        expect(body).not.toMatch(
          /frankfurt|francfort|fráncfort|francoforte|φρανκφούρτη|франкфурт/i,
        );
        expect(body).not.toMatch(
          /encrypt|verschlüsselt|chiffré|cifrado|crittograf|versleuteld|encriptado|zaszyfrowan|krypteret|κρυπτογραφ|зашифрован/i,
        );
      }
    }
  });

  it("sets html lang from the locale", () => {
    const mail = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "fr",
      trial: false,
    });
    expect(mail.html).toContain('<html lang="fr"');
  });

  it("uses the Russian paucal for a 34-day trial", () => {
    const mail = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "ru",
      trial: true,
    });
    expect(mail.text).toContain("34 дня тарифа Solo");
    expect(mail.html).toContain("34 дня");
    expect(mail.text).not.toContain("34 дней");
    const one = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "ru",
      trial: true,
      trialDays: 1,
    });
    const eleven = buildWelcomeE0Email({
      appOrigin: ORIGIN,
      locale: "ru",
      trial: true,
      trialDays: 11,
    });
    expect(one.text).toContain("1 день тарифа Solo");
    expect(eleven.text).toContain("11 дней тарифа Solo");
  });
});
