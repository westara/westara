import { describe, expect, it } from "vitest";

import { buildMarketingAuthChromeOverlay } from "@/lib/i18n/auth-funnel-from-marketing-shared";
import esForm from "@/lib/i18n/auth-funnel-locales/es.json";
import frForm from "@/lib/i18n/auth-funnel-locales/fr.json";
import itForm from "@/lib/i18n/auth-funnel-locales/it.json";
import { deepMergeMessages } from "@/lib/i18n/deep-merge-messages-shared";

describe("buildMarketingAuthChromeOverlay", () => {
  it("maps Spanish marketing chrome into auth.site + form keys merge cleanly", () => {
    const chrome = buildMarketingAuthChromeOverlay("es");
    const auth = chrome.auth as Record<string, unknown>;
    const site = auth.site as Record<string, string>;
    expect(site.signIn).toMatch(/sesión|Iniciar/i);
    expect(site.headerCta).toMatch(/Prueba gratis/i);
    expect(site.headerCta).not.toMatch(/34/);
    expect(site.footerPrivacy).toMatch(/Privacidad/i);
    expect(site.footerProductColumn.length).toBeGreaterThan(0);
    expect(site.footerLegalColumn.length).toBeGreaterThan(0);
    expect(site.footerHome.length).toBeGreaterThan(0);
    expect(site.footerHome.toLowerCase()).not.toBe(
      site.footerProductColumn.toLowerCase(),
    );
    expect(site.footerContact.length).toBeGreaterThan(0);
    expect(site.footerSecurity.length).toBeGreaterThan(0);
    expect(site.cookieSettings.length).toBeGreaterThan(0);
    expect(site.footerCopyright).toMatch(/\{year\}/);
    expect(site.footerTagline).not.toMatch(/Start9|self-?host|selbst\s*host/i);
    expect(site.footerTagline).toMatch(/SaaS|Software/i);
    expect(site.overview.length).toBeGreaterThan(1);
    expect(site.learnMore.length).toBeGreaterThan(1);
    const landing = auth.landing as {
      paths: {
        title: string;
        steps: Record<string, { title: string; body: string }>;
        proofLabel: string;
        footnote: string;
      };
    };
    expect(landing.paths.title.length).toBeGreaterThan(3);
    expect(landing.paths.steps["0"]?.title.length).toBeGreaterThan(3);
    expect(landing.paths.steps["2"]?.body.length).toBeGreaterThan(8);
    expect(landing.paths.proofLabel.length).toBeGreaterThan(4);
    expect(landing.paths.footnote.length).toBeGreaterThan(8);
    const brand = (auth.marketing as { brand: { trustFootnote: string } })
      .brand;
    // Footnote is short legal whisper — not a duplicate of the full trust strip.
    expect(brand.trustFootnote.toLowerCase()).toMatch(
      /asesoramiento|financiero|cifrado|acceso/,
    );

    const merged = deepMergeMessages(
      { auth: { form: { email: "Email" } } },
      deepMergeMessages(chrome, esForm as Record<string, unknown>),
    );
    const form = (merged.auth as { form: { email: string } }).form;
    expect(form.email).toBe("Correo electrónico");
    const login = (merged.auth as { login: { createAccount: string } }).login;
    expect(login.createAccount).toBe("Crear cuenta");
    const verify = (merged.auth as { verifyEmail: { titlePending: string } })
      .verifyEmail;
    expect(verify.titlePending).toMatch(/Confirme/i);
  });

  it("maps French form pack verify + errors", () => {
    const chrome = buildMarketingAuthChromeOverlay("fr");
    const merged = deepMergeMessages(
      {},
      deepMergeMessages(chrome, frForm as Record<string, unknown>),
    );
    const errors = (merged.auth as { errors: { credentialsSignin: string } })
      .errors;
    expect(errors.credentialsSignin.toLowerCase()).toMatch(
      /e-mail|mot de passe/,
    );
    const pages = merged.pages as {
      login: { title: string };
    };
    expect(pages.login.title).toMatch(/Connexion/);
    const auth = merged.auth as {
      pricing: { title: string; plans: { free: { label: string } } };
      plansPage: { faq: { optionalModules: { q: string } } };
      householdInvite: { title: string };
      landing: { privacyVault: { title: string } };
      site: { legalLinksNewTabHint: string };
    };
    expect(auth.pricing.title.toLowerCase()).toMatch(/offre/);
    expect(auth.pricing.plans.free.label).toMatch(/Gratuit/);
    expect(auth.plansPage.faq.optionalModules.q.length).toBeGreaterThan(8);
    expect(auth.householdInvite.title).toMatch(/Invitation/);
    // Extra-locale privacy vault is the EN homepage freeze.
    expect(auth.landing.privacyVault.title).toBe("Behind your sign-in.");
    expect(auth.site.legalLinksNewTabHint.toLowerCase()).toMatch(/onglet/);
    const landing = auth.landing as {
      privacyVault: { title: string };
      hero: { proofAria: string; proofPills: Record<string, string> };
      household: { title: string; features: Record<string, { title: string }> };
      audience: { title: string };
      pricingTeaser: { compareLink: string };
    };
    expect(landing.hero.proofAria.toLowerCase()).toMatch(/gratuit/);
    expect(landing.hero.proofPills["0"]).toMatch(/EUR|devise/i);
    expect(landing.household.title.toLowerCase()).toMatch(/foyer|budget/);
    expect(landing.household.features["0"]?.title.toLowerCase()).toMatch(
      /budget/,
    );
    expect(landing.audience.title.toLowerCase()).toMatch(/vous/);
    expect(landing.pricingTeaser.compareLink.toLowerCase()).toMatch(/offre/);
  });

  it("maps Italian marketing chrome and formal Lei form pack", () => {
    const chrome = buildMarketingAuthChromeOverlay("it");
    const auth = chrome.auth as Record<string, unknown>;
    const site = auth.site as Record<string, string>;
    expect(site.signIn).toMatch(/Accedi/);
    expect(site.headerCta).toMatch(/Prova gratis/i);
    expect(site.headerCta).not.toMatch(/34/);
    expect(site.footerImprint).toMatch(/Note legali/i);
    expect(site.footerTagline).toMatch(/SaaS|Software|Germania/i);
    expect(site.footerTagline).not.toMatch(/Start9|self-?host/i);
    expect(site.footerHome.toLowerCase()).not.toBe(
      site.footerProductColumn.toLowerCase(),
    );

    const brand = (auth.marketing as { brand: { trustFootnote: string } })
      .brand;
    expect(brand.trustFootnote.toLowerCase()).toMatch(
      /consulenza|finanziaria|crittograf|accesso/,
    );

    const merged = deepMergeMessages(
      {},
      deepMergeMessages(chrome, itForm as Record<string, unknown>),
    );
    const form = (merged.auth as { form: { displayName: string } }).form;
    expect(form.displayName).toMatch(/Il suo nome/);
    const login = (merged.auth as { login: { alreadyHaveAccount: string } })
      .login;
    expect(login.alreadyHaveAccount).toMatch(/Ha già/);
    expect(login.alreadyHaveAccount).not.toMatch(/\bHai\b/);
    const verify = (merged.auth as { verifyEmail: { titlePending: string } })
      .verifyEmail;
    expect(verify.titlePending).toMatch(/Confermi/i);
    const pages = merged.pages as { login: { title: string } };
    expect(pages.login.title).toMatch(/Accedi/);
  });
});

describe("deepMergeMessages", () => {
  it("overwrites leaves and merges nested objects", () => {
    const result = deepMergeMessages(
      { a: { b: 1, c: 2 }, d: 3 },
      { a: { b: 9 }, e: 4 },
    );
    expect(result).toEqual({ a: { b: 9, c: 2 }, d: 3, e: 4 });
  });
});
