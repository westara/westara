"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";
import { z } from "zod";

import { authErrorCopyKey } from "@/lib/auth/auth-error-code-shared";
import {
  AUTH_GROK_PRIVACY_HREF,
  AUTH_PLANS_HELP_HREF,
  AUTH_PLANS_HREF,
  AUTH_PRICING_ANCHOR_ID,
  AUTH_PRICING_SIGN_UP_HREF,
  AUTH_PRICING_WELCOME_HREF,
  AUTH_PRIVACY_VAULT_HELP_HREF,
  type AuthMarketingPageId,
  authPricingHrefForPage,
} from "@/lib/captain/auth/auth-marketing-shared";
import { sortPricingComparisonRowIds } from "@/lib/captain/auth/pricing-marketing-shared";
import type { HouseholdRole } from "@/lib/household/roles-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export type AuthMarketingBullet = { text: string; secure?: boolean };

type AuthTranslator = ReturnType<typeof useTranslations>;

/**
 * Guard against Turbopack/HMR stale message modules (MISSING_MESSAGE crashes
 * welcome / plans / footer when a new site.* key is not yet in the catalog).
 */
function safeAuthT(t: AuthTranslator, key: string, fallback: string): string {
  if (typeof t.has === "function" && !t.has(key)) return fallback;
  try {
    const value = t(key);
    return typeof value === "string" && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

function safeAuthRaw(t: AuthTranslator, key: string, fallback: string): string {
  if (typeof t.has === "function" && !t.has(key)) return fallback;
  try {
    const value = t.raw(key);
    return typeof value === "string" && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

/** DE/EN fallbacks for new company-plate footer keys (auth.site.*). */
const SITE_FOOTER_FALLBACKS = {
  en: {
    footerCopyright: "© {year} Westara",
    footerProductColumn: "Product",
    footerLegalColumn: "Legal",
    footerHome: "Overview",
    footerContact: "Contact",
    footerSecurity: "Security",
    footerCancelContracts: "Cancel contracts here",
    footerAria: "Footer",
    cookieSettings: "Cookie settings",
    legalLinksNewTabHint: "Opens in a new tab",
  },
  de: {
    footerCopyright: "© {year} Westara",
    footerProductColumn: "Produkt",
    footerLegalColumn: "Rechtliches",
    footerHome: "Übersicht",
    footerContact: "Kontakt",
    footerSecurity: "Sicherheit",
    footerCancelContracts: "Verträge hier kündigen",
    footerAria: "Fußzeile",
    cookieSettings: "Cookie-Einstellungen",
    legalLinksNewTabHint: "Öffnet in neuem Tab",
  },
  fr: {
    footerCopyright: "© {year} Westara",
    footerProductColumn: "Produit",
    footerLegalColumn: "Juridique",
    footerHome: "Aperçu",
    footerContact: "Contact",
    footerSecurity: "Sécurité",
    footerCancelContracts: "Résilier les contrats ici",
    footerAria: "Pied de page",
    cookieSettings: "Paramètres des cookies",
    legalLinksNewTabHint: "S’ouvre dans un nouvel onglet",
  },
  it: {
    footerCopyright: "© {year} Westara",
    footerProductColumn: "Prodotto",
    footerLegalColumn: "Note legali",
    footerHome: "Panoramica",
    footerContact: "Contatti",
    footerSecurity: "Sicurezza",
    footerCancelContracts: "Disdire i contratti qui",
    footerAria: "Piè di pagina",
    cookieSettings: "Impostazioni cookie",
    legalLinksNewTabHint: "Si apre in una nuova scheda",
  },
  pt: {
    footerCopyright: "© {year} Westara",
    footerProductColumn: "Produto",
    footerLegalColumn: "Jurídico",
    footerHome: "Visão geral",
    footerContact: "Contacto",
    footerSecurity: "Segurança",
    footerCancelContracts: "Cancelar contratos aqui",
    footerAria: "Rodapé",
    cookieSettings: "Definições de cookies",
    legalLinksNewTabHint: "Abre num novo separador",
  },
  nl: {
    footerCopyright: "© {year} Westara",
    footerProductColumn: "Product",
    footerLegalColumn: "Juridisch",
    footerHome: "Overzicht",
    footerContact: "Contact",
    footerSecurity: "Beveiliging",
    footerCancelContracts: "Contracten hier opzeggen",
    footerAria: "Voettekst",
    cookieSettings: "Cookie-instellingen",
    legalLinksNewTabHint: "Opent in een nieuw tabblad",
  },
  da: {
    footerCopyright: "© {year} Westara",
    footerProductColumn: "Produkt",
    footerLegalColumn: "Juridisk",
    footerHome: "Overblik",
    footerContact: "Kontakt",
    footerSecurity: "Sikkerhed",
    footerCancelContracts: "Opsig aftaler her",
    footerAria: "Sidefod",
    cookieSettings: "Cookieindstillinger",
    legalLinksNewTabHint: "Åbner i et nyt faneblad",
  },
  pl: {
    footerCopyright: "© {year} Westara",
    footerProductColumn: "Produkt",
    footerLegalColumn: "Informacje prawne",
    footerHome: "Przegląd",
    footerContact: "Kontakt",
    footerSecurity: "Bezpieczeństwo",
    footerCancelContracts: "Wypowiedz umowy tutaj",
    footerAria: "Stopka",
    cookieSettings: "Ustawienia plików cookie",
    legalLinksNewTabHint: "Otwiera się w nowej karcie",
  },
} as const;

const CANCEL_CONTRACTS_FALLBACK: Record<string, string> = {
  da: "Opsig aftaler her",
  de: "Verträge hier kündigen",
  el: "Ακύρωση συμβάσεων εδώ",
  en: "Cancel contracts here",
  es: "Cancelar contratos aquí",
  fr: "Résilier les contrats ici",
  it: "Disdire i contratti qui",
  nl: "Contracten hier opzeggen",
  pl: "Wypowiedz umowy tutaj",
  pt: "Cancelar contratos aqui",
  ru: "Расторгнуть договоры здесь",
};

const PRICING_PLAN_IDS = ["free", "pro", "family"] as const;

const PRICING_PLAN_INCLUDE_COUNTS: Record<
  (typeof PRICING_PLAN_IDS)[number],
  number
> = {
  free: 3,
  // Live bank sync moved to `comingSoon` (not live in prod yet — canon v1.6).
  pro: 3,
  family: 4,
};

export function useAuthCopy() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const footerFb =
    locale === "de"
      ? SITE_FOOTER_FALLBACKS.de
      : locale === "fr"
        ? SITE_FOOTER_FALLBACKS.fr
        : locale === "it"
          ? SITE_FOOTER_FALLBACKS.it
          : locale === "pt"
            ? SITE_FOOTER_FALLBACKS.pt
            : locale === "nl"
              ? SITE_FOOTER_FALLBACKS.nl
              : locale === "da"
                ? SITE_FOOTER_FALLBACKS.da
                : locale === "pl"
                  ? SITE_FOOTER_FALLBACKS.pl
                  : SITE_FOOTER_FALLBACKS.en;

  return useMemo(() => {
    const validation = {
      emailInvalid: t("form.validation.emailInvalid"),
      passwordRequired: t("form.validation.passwordRequired"),
      passwordMin: t("form.validation.passwordMin"),
      nameRequired: t("form.validation.nameRequired"),
    };

    const emailField = z.email({ error: validation.emailInvalid });

    const signInSchema = z.object({
      email: emailField,
      password: z.string().min(1, validation.passwordRequired),
    });

    const magicLinkSchema = z.object({
      email: emailField,
    });

    const registerSchema = z.object({
      email: emailField,
      password: z.string().min(10, validation.passwordMin).max(128),
      displayName: z.string().max(80).optional(),
    });

    const signUpSchema = z.object({
      email: emailField,
      password: z.string().min(10, validation.passwordMin).max(128),
      displayName: z.string().trim().min(1, validation.nameRequired).max(80),
    });

    const authError = (code: string) => t(`errors.${authErrorCopyKey(code)}`);

    const brandBullets: AuthMarketingBullet[] = [
      { text: t("marketing.brand.bullets.briefing") },
      { text: t("marketing.brand.bullets.yearPlan") },
      { text: t("marketing.brand.bullets.private"), secure: true },
    ];

    const signUpBullets: AuthMarketingBullet[] = [
      { text: t("marketing.signUp.bullets.freePlan") },
      { text: t("marketing.signUp.bullets.euVault"), secure: true },
      { text: t("marketing.signUp.bullets.familyPlan") },
    ];

    const marketingBrand = {
      badge: t("marketing.brand.badge"),
      title: t("marketing.brand.title"),
      headline: t("marketing.brand.headline"),
      subtitle: t("marketing.brand.subtitle"),
      bullets: brandBullets,
      trustStrip: t("marketing.brand.trustStrip"),
      trustFootnote: t("marketing.brand.trustFootnote"),
      trustFootnoteHref: AUTH_GROK_PRIVACY_HREF,
      trustFootnoteLinkLabel: t("marketing.brand.grokPrivacyLink"),
      showGrokDisclosure: true as const,
    };

    const marketingSignUp = {
      badge: t("marketing.signUp.badge"),
      title: t("marketing.brand.title"),
      headline: undefined,
      subtitle: t("marketing.signUp.subtitle"),
      bullets: signUpBullets,
      trustStrip: t("marketing.brand.trustStrip"),
      trustFootnote: t("marketing.brand.trustFootnote"),
      trustFootnoteHref: AUTH_GROK_PRIVACY_HREF,
      trustFootnoteLinkLabel: t("marketing.brand.grokPrivacyLink"),
      showGrokDisclosure: true as const,
    };

    const pricingPlans = PRICING_PLAN_IDS.map((id) => ({
      slug: id,
      id:
        id === "free" ? "saas_free" : id === "pro" ? "saas_pro" : "saas_family",
      label: t(`pricing.plans.${id}.label`),
      jobTitle: t(`pricing.plans.${id}.jobTitle`),
      priceFallback: t(`pricing.plans.${id}.priceFallback`),
      yearlySavingsLabel:
        id === "free" ? null : t(`pricing.plans.${id}.yearlySavingsLabel`),
      description: t(`pricing.plans.${id}.description`),
      badge: id === "free" ? null : t(`pricing.plans.${id}.badge`),
      cta: t(`pricing.plans.${id}.cta`),
      includes: Array.from(
        { length: PRICING_PLAN_INCLUDE_COUNTS[id] },
        (_, i) => t(`pricing.plans.${id}.includes.${i}`),
      ),
      notIncluded:
        id === "free" ? t("pricing.plans.free.notIncluded") : undefined,
      comingSoon: id === "pro" ? t("pricing.plans.pro.comingSoon") : undefined,
      recommended: id === "pro",
    }));

    const comparisonRows = sortPricingComparisonRowIds().map((rowId) => ({
      id: rowId,
      label: t(`pricing.comparison.rows.${rowId}`),
    }));

    const verifySteps = [
      t("verifyEmail.steps.confirmLink"),
      t("verifyEmail.steps.signIn"),
      t("verifyEmail.steps.setup"),
      t("verifyEmail.steps.openBridge"),
    ];

    const grokBullets = [
      t("grokPrivacy.bullets.equities"),
      t("grokPrivacy.bullets.budget"),
      t("grokPrivacy.dpaLine"),
      t("grokPrivacy.bullets.vault"),
    ];

    const accountSourceChips = [0, 1, 2].map((i) =>
      t(`marketing.accountSourceChips.${i}`),
    );

    const socialQuotes = [0, 1, 2].map((i) => ({
      text: t(`landing.socialProof.quotes.${i}.text`),
      attribution: t(`landing.socialProof.quotes.${i}.attribution`),
    }));

    const benefitItems = [
      {
        title: t("marketing.brand.bullets.briefing"),
        secure: false,
      },
      {
        title: t("marketing.brand.bullets.yearPlan"),
        secure: false,
      },
      {
        title: t("marketing.brand.bullets.private"),
        secure: true,
      },
    ];

    const audienceTiles = [
      {
        id: "solo",
        title: t("landing.audience.solo.title"),
        description: t("landing.audience.solo.description"),
      },
      {
        id: "family",
        title: t("landing.audience.family.title"),
        description: t("landing.audience.family.description"),
      },
    ];

    /**
     * Full FAQ catalog stays in messages (parity / reuse).
     * Tarife page only surfaces high-intent blockers; Help owns the library.
     */
    const plansFaq = [
      {
        id: "optionalModules",
        question: t("plansPage.faq.optionalModules.q"),
        answer: t("plansPage.faq.optionalModules.a"),
      },
      {
        id: "missingOnFree",
        question: t("plansPage.faq.missingOnFree.q"),
        answer: t("plansPage.faq.missingOnFree.a"),
      },
      {
        id: "multiCurrency",
        question: t("plansPage.faq.multiCurrency.q"),
        answer: t("plansPage.faq.multiCurrency.a"),
      },
      {
        id: "bitcoin",
        question: t("plansPage.faq.bitcoin.q"),
        answer: t("plansPage.faq.bitcoin.a"),
      },
      {
        id: "privacy",
        question: t("plansPage.faq.privacy.q"),
        answer: t("plansPage.faq.privacy.a"),
      },
      {
        id: "proOrFamily",
        question: t("plansPage.faq.proOrFamily.q"),
        answer: t("plansPage.faq.proOrFamily.a"),
      },
      {
        id: "whenPaid",
        question: t("plansPage.faq.whenPaid.q"),
        answer: t("plansPage.faq.whenPaid.a"),
      },
      {
        id: "trial",
        question: t("plansPage.faq.trial.q"),
        answer: t("plansPage.faq.trial.a"),
      },
      {
        id: "cancel",
        question: t("plansPage.faq.cancel.q"),
        answer: t("plansPage.faq.cancel.a"),
      },
      {
        id: "sovereign",
        question: t("plansPage.faq.sovereign.q"),
        answer: t("plansPage.faq.sovereign.a"),
      },
    ];
    /** Purchase objections only — free limits · Solo vs Family · trial */
    const plansBlockers = plansFaq.filter((item) =>
      ["missingOnFree", "proOrFamily", "trial"].includes(item.id),
    );

    return {
      site: {
        brandName: t("site.brandName"),
        footerTagline: t("site.footerTagline"),
        // Template with `{year}` — use raw; footer fills year via marketingFooterCopyright.
        footerCopyright: safeAuthRaw(
          t,
          "site.footerCopyright",
          footerFb.footerCopyright,
        ),
        footerProductColumn: safeAuthT(
          t,
          "site.footerProductColumn",
          footerFb.footerProductColumn,
        ),
        footerLegalColumn: safeAuthT(
          t,
          "site.footerLegalColumn",
          footerFb.footerLegalColumn,
        ),
        footerHome: safeAuthT(t, "site.footerHome", footerFb.footerHome),
        footerContact: safeAuthT(
          t,
          "site.footerContact",
          footerFb.footerContact,
        ),
        footerSecurity: safeAuthT(
          t,
          "site.footerSecurity",
          footerFb.footerSecurity,
        ),
        footerAria: safeAuthT(t, "site.footerAria", footerFb.footerAria),
        cookieSettings: safeAuthT(
          t,
          "site.cookieSettings",
          footerFb.cookieSettings,
        ),
        legalLinksNewTabHint: safeAuthT(
          t,
          "site.legalLinksNewTabHint",
          footerFb.legalLinksNewTabHint,
        ),
        footerPrivacy: t("site.footerPrivacy"),
        footerImprint: t("site.footerImprint"),
        footerTerms: t("site.footerTerms"),
        footerCancelContracts: safeAuthT(
          t,
          "site.footerCancelContracts",
          CANCEL_CONTRACTS_FALLBACK[locale] ?? CANCEL_CONTRACTS_FALLBACK.en,
        ),
        footerOverview: t("site.footerOverview"),
        footerPlans: t("site.footerPlans"),
        footerHelp: t("site.footerHelp"),
        headerCta: t("site.headerCta"),
        navAria: t("site.navAria"),
        product: t("site.product"),
        plans: t("site.plans"),
        overview: t("site.overview"),
        help: t("site.help"),
        signIn: t("site.signIn"),
        learnMore: t("site.learnMore"),
        seePlans: t("site.seePlans"),
        openMenu: t("site.openMenu"),
        closeMenu: t("site.closeMenu"),
      },
      landing: {
        hero: {
          seeHowItWorks: t("landing.hero.seeHowItWorks"),
          trialLine: t("landing.hero.trialLine"),
          microLine: t("landing.hero.microLine"),
          proofAria: t("landing.hero.proofAria"),
          proofPills: [0, 1, 2].map((i) => t(`landing.hero.proofPills.${i}`)),
        },
        privacyVault: {
          title: t("landing.privacyVault.title"),
          subtitle: t("landing.privacyVault.subtitle"),
          pillars: [0, 1, 2].map((i) => ({
            id: `privacy-pillar-${i}`,
            title: t(`landing.privacyVault.pillars.${i}.title`),
            description: t(`landing.privacyVault.pillars.${i}.description`),
          })),
          helpHref: AUTH_PRIVACY_VAULT_HELP_HREF,
          helpLink: t("landing.privacyVault.helpLink"),
          footnote: t("landing.privacyVault.footnote"),
        },
        paths: {
          title: t("landing.paths.title"),
          subtitle: t("landing.paths.subtitle"),
          steps: [0, 1, 2].map((i) => ({
            title: t(`landing.paths.steps.${i}.title`),
            body: t(`landing.paths.steps.${i}.body`),
          })),
          proofLabel: t("landing.paths.proofLabel"),
          portfolio: {
            title: t("landing.paths.portfolio.title"),
            description: t("landing.paths.portfolio.description"),
          },
          household: {
            title: t("landing.paths.household.title"),
            description: t("landing.paths.household.description"),
          },
          footnote: t("landing.paths.footnote"),
        },
        benefits: {
          title: t("landing.benefits.title"),
          subtitle: t("landing.benefits.subtitle"),
          items: benefitItems,
        },
        household: {
          title: t("landing.household.title"),
          subtitle: t("landing.household.subtitle"),
          features: [0, 1, 2].map((i) => ({
            id: `household-feature-${i}`,
            title: t(`landing.household.features.${i}.title`),
            description: t(`landing.household.features.${i}.description`),
          })),
        },
        audience: {
          title: t("landing.audience.title"),
          subtitle: t("landing.audience.subtitle"),
          tiles: audienceTiles,
        },
        socialProof: {
          title: t("landing.socialProof.title"),
          subtitle: t("landing.socialProof.subtitle"),
          quotes: socialQuotes,
          trustLine: t("landing.socialProof.trustLine"),
        },
        pricingTeaser: {
          line: t("pricing.teaserLine"),
          compareLink: t("landing.pricingTeaser.compareLink"),
        },
        finalCta: {
          headline: t("landing.finalCta.headline"),
          subtitle: t("landing.finalCta.subtitle"),
          button: t("landing.finalCta.button"),
          trustLine: t("landing.finalCta.trustLine"),
        },
      },
      loginPage: {
        headline: t("loginPage.headline"),
        subtitle: t("loginPage.subtitle"),
        trustWhisper: t("loginPage.trustWhisper"),
      },
      authConversion: {
        loginBrand: {
          aria: t("authConversion.loginBrand.aria"),
          eyebrow: t("authConversion.loginBrand.eyebrow"),
          headline: t("authConversion.loginBrand.headline"),
          subtitle: t("authConversion.loginBrand.subtitle"),
        },
        signUpBrand: {
          aria: t("authConversion.signUpBrand.aria"),
          eyebrow: t("authConversion.signUpBrand.eyebrow"),
          headline: t("authConversion.signUpBrand.headline"),
          subtitle: t("authConversion.signUpBrand.subtitle"),
        },
      },
      plansPage: {
        eyebrow: t("plansPage.eyebrow"),
        ctaFree: t("plansPage.ctaFree"),
        ctaUpgrade: t("plansPage.ctaUpgrade"),
        faqTitle: t("plansPage.faqTitle"),
        helpLink: t("plansPage.helpLink"),
        helpHref: AUTH_PLANS_HELP_HREF,
        /** Full catalog (tests / future); prefer blockers on /plans UI */
        faq: plansFaq,
        blockers: plansBlockers,
      },
      marketingBrand,
      marketingSignUp,
      freePlanLine: t("marketing.freePlanLine"),
      grokOptionalLine: t("marketing.grokOptionalLine"),
      bridgePreview: {
        eyebrow: t("bridgePreview.eyebrow"),
        title: t("bridgePreview.title"),
        subtitle: t("bridgePreview.subtitle"),
        caption: t("bridgePreview.caption"),
        sampleBadge: t("bridgePreview.sampleBadge"),
        sampleBadgeAria: t("bridgePreview.sampleBadgeAria"),
        heroSources: accountSourceChips,
        heroMergedCaption: t("bridgePreview.heroMergedCaption"),
        ariaLabel: t("bridgePreview.ariaLabel"),
        homeCurrencyBadge: (currency: string) =>
          formatMessage(t.raw("bridgePreview.homeCurrencyBadge"), {
            currency,
          }),
        homeCurrencyAria: (currency: string) =>
          formatMessage(t.raw("bridgePreview.homeCurrencyAria"), {
            currency,
          }),
        holdingsEyebrow: t("bridgePreview.holdingsEyebrow"),
        holdingsTitle: t("bridgePreview.holdingsTitle"),
        holdingsSubtitle: t("bridgePreview.holdingsSubtitle"),
        holdingsAria: t("bridgePreview.holdingsAria"),
        allocationLabels: {
          equity: t("bridgePreview.allocation.equity"),
          us_equity: t("bridgePreview.allocation.us_equity"),
          eu_equity: t("bridgePreview.allocation.eu_equity"),
          bitcoin: t("bridgePreview.allocation.bitcoin"),
          cash: t("bridgePreview.allocation.cash"),
        },
      },
      householdPreview: {
        eyebrow: t("householdPreview.eyebrow"),
        title: t("householdPreview.title"),
        subtitle: t("householdPreview.subtitle"),
        caption: t("householdPreview.caption"),
        sampleBadge: t("householdPreview.sampleBadge"),
        sampleBadgeAria: t("householdPreview.sampleBadgeAria"),
        ariaLabel: t("householdPreview.ariaLabel"),
        categoriesTitle: t("householdPreview.categoriesTitle"),
        kpis: {
          income: t("householdPreview.kpis.income"),
          spent: t("householdPreview.kpis.spent"),
          net: t("householdPreview.kpis.net"),
          planUsed: t("householdPreview.kpis.planUsed"),
        },
        kpiHints: {
          incomePlanned: (amount: string) =>
            formatMessage(t.raw("householdPreview.kpiHints.incomePlanned"), {
              amount,
            }),
          spentPlanned: (amount: string) =>
            formatMessage(t.raw("householdPreview.kpiHints.spentPlanned"), {
              amount,
            }),
          netPlanned: (amount: string) =>
            formatMessage(t.raw("householdPreview.kpiHints.netPlanned"), {
              amount,
            }),
          categories: (count: number) =>
            formatMessage(t.raw("householdPreview.kpiHints.categories"), {
              count,
            }),
        },
        mood: {
          title: t("householdPreview.mood.title"),
          message: t("householdPreview.mood.message"),
        },
        categories: {
          rent: t("householdPreview.categories.rent"),
          groceries: t("householdPreview.categories.groceries"),
          transport: t("householdPreview.categories.transport"),
          childcare: t("householdPreview.categories.childcare"),
        },
        categoryMeta: {
          share: t.raw("householdPreview.categoryMeta.share"),
          planUsed: (pct: number) =>
            formatMessage(t.raw("householdPreview.categoryMeta.planUsed"), {
              pct,
            }),
        },
      },
      confirmSignIn: {
        title: t("confirmSignIn.title"),
        description: t("confirmSignIn.description"),
        signingInAs: (email: string) =>
          formatMessage(t.raw("confirmSignIn.signingInAs"), { email }),
        complete: t("confirmSignIn.complete"),
        invalidLink: t("confirmSignIn.invalidLink"),
        backToLogin: t("confirmSignIn.backToLogin"),
      },
      form: {
        email: t("form.email"),
        password: t("form.password"),
        displayName: t("form.displayName"),
        emailPlaceholder: t("form.emailPlaceholder"),
        passwordPlaceholder: t("form.passwordPlaceholder"),
        namePlaceholder: t("form.namePlaceholder"),
        passwordMinPlaceholder: t("form.passwordMinPlaceholder"),
        showPassword: t("form.showPassword"),
        hidePassword: t("form.hidePassword"),
        accountLabel: t("form.accountLabel"),
        passwordReqsAria: t("form.passwordReqsAria"),
        passwordReqs: {
          minLength: t("form.passwordReqs.minLength"),
          notCommon: t("form.passwordReqs.notCommon"),
          notEmailLocal: t("form.passwordReqs.notEmailLocal"),
        },
      },
      validation,
      signInSchema,
      magicLinkSchema,
      registerSchema,
      signUpSchema,
      authError,
      login: {
        views: {
          signin: t("login.views.signin"),
          magic: t("login.views.magic"),
          register: t("login.views.register"),
        },
        cardSubtitles: {
          signin: null,
          magic: null,
          register: t("login.cardSubtitleRegister"),
        } as const,
        cardSubtitleRegister: t("login.cardSubtitleRegister"),
        banners: {
          verified: t("login.banners.verified"),
          registered: t("login.banners.registered"),
        },
        signingIn: t("login.signingIn"),
        forgotPassword: t("login.forgotPassword"),
        magicIntro: t("login.magicIntro"),
        forgotSent: (maskedEmail: string) =>
          t("login.forgotSent", { maskedEmail }),
        forgotSentGeneric: t("login.forgotSentGeneric"),
        forgotSpamHint: t("login.forgotSpamHint"),
        resendSignInLink: t("login.resendSignInLink"),
        resendSignInLinkIn: (seconds: number) =>
          t("login.resendSignInLinkIn", { seconds }),
        setPasswordBanner: t("login.setPasswordBanner"),
        setPasswordAction: t("login.setPasswordAction"),
        dismissSetPassword: t("login.dismissSetPassword"),
        usePasswordInstead: t("login.usePasswordInstead"),
        sendMagicLink: t("login.sendMagicLink"),
        sending: t("login.sending"),
        creatingAccount: t("login.creatingAccount"),
        createAccount: t("login.createAccount"),
        alreadyHaveAccount: t("login.alreadyHaveAccount"),
        newHere: t("login.newHere"),
        createAnAccount: t("login.createAnAccount"),
        needAccount: t("login.needAccount"),
        createOne: t("login.createOne"),
        twoFactor: {
          title: t("login.twoFactor.title"),
          subtitle: t("login.twoFactor.subtitle"),
          codeLabel: t("login.twoFactor.codeLabel"),
          submit: t("login.twoFactor.submit"),
          submitting: t("login.twoFactor.submitting"),
          useRecovery: t("login.twoFactor.useRecovery"),
          useTotp: t("login.twoFactor.useTotp"),
          recoveryTitle: t("login.twoFactor.recoveryTitle"),
          recoverySubtitle: t("login.twoFactor.recoverySubtitle"),
          recoveryLabel: t("login.twoFactor.recoveryLabel"),
          invalid: t("login.twoFactor.invalid"),
          signOut: t("login.twoFactor.signOut"),
          rateLimited: t("login.twoFactor.rateLimited"),
        },
      },
      signUp: {
        title: t("signUp.title"),
        cardSubtitle: t("signUp.cardSubtitle"),
        closedTitle: t("signUp.closedTitle"),
        closedDescription: t("signUp.closedDescription"),
        alreadyHaveAccount: t("signUp.alreadyHaveAccount"),
        notesConsentLabel: t("signUp.notesConsentLabel"),
        notesConsentHint: t("signUp.notesConsentHint"),
      },
      verifyEmail: {
        badge: t("verifyEmail.badge"),
        setupEyebrow: t("verifyEmail.setupEyebrow"),
        headline: t("verifyEmail.headline"),
        reassurance: t("verifyEmail.reassurance"),
        stepHint: t("verifyEmail.stepHint"),
        stepsLabel: t("verifyEmail.stepsLabel"),
        marketingSubtitle: t("verifyEmail.marketingSubtitle"),
        titlePending: t("verifyEmail.titlePending"),
        titleVerified: t("verifyEmail.titleVerified"),
        subtitlePending: t("verifyEmail.subtitlePending"),
        subtitleVerified: t("verifyEmail.subtitleVerified"),
        inboxHint: t("verifyEmail.inboxHint"),
        verifying: t("verifyEmail.verifying"),
        resend: t("verifyEmail.resend"),
        continueSignIn: t("verifyEmail.continueSignIn"),
        backSignIn: t("verifyEmail.backSignIn"),
        verificationFailed: t("verifyEmail.verificationFailed"),
        resendFailed: t("verifyEmail.resendFailed"),
        emailSent: t("verifyEmail.emailSent"),
        missingEmail: t("verifyEmail.missingEmail"),
        missingEmailHint: t("verifyEmail.missingEmailHint"),
        goSignUp: t("verifyEmail.goSignUp"),
        confirmCta: t("verifyEmail.confirmCta"),
        steps: verifySteps,
      },
      inviteOnly: {
        line: t("inviteOnly.line"),
        cta: t("inviteOnly.cta"),
      },
      householdInvite: {
        loadingAria: t("householdInvite.loadingAria"),
        title: t("householdInvite.title"),
        titleAccepted: t("householdInvite.titleAccepted"),
        subtitleReview: t("householdInvite.subtitleReview"),
        subtitleInvited: (inviterName: string, householdName: string) =>
          formatMessage(t.raw("householdInvite.subtitleInvited"), {
            inviterName,
            householdName,
          }),
        subtitleJoined: (householdName: string) =>
          formatMessage(t.raw("householdInvite.subtitleJoined"), {
            householdName,
          }),
        householdFallback: t("householdInvite.householdFallback"),
        roleLabel: t("householdInvite.roleLabel"),
        inviteEmailLabel: t("householdInvite.inviteEmailLabel"),
        errors: {
          missingToken: t("householdInvite.errors.missingToken"),
          notFound: t("householdInvite.errors.notFound"),
          expired: t("householdInvite.errors.expired"),
          acceptFailed: t("householdInvite.errors.acceptFailed"),
        },
        emailMismatch: (email: string) =>
          formatMessage(t.raw("householdInvite.emailMismatch"), { email }),
        emailLockedHint: (email: string) =>
          formatMessage(t.raw("householdInvite.emailLockedHint"), { email }),
        goToDashboard: t("householdInvite.goToDashboard"),
        signInToAccept: t("householdInvite.signInToAccept"),
        createAccount: t("householdInvite.createAccount"),
        switchAccount: t("householdInvite.switchAccount"),
        acceptInvite: t("householdInvite.acceptInvite"),
        joining: t("householdInvite.joining"),
        roleLabelFor: (role: HouseholdRole) =>
          t(`householdInvite.roles.${role}`),
      },
      sovereignSetup: {
        marketing: {
          badge: t("sovereignSetup.marketing.badge"),
          subtitle: t("sovereignSetup.marketing.subtitle"),
          bullets: [
            t("sovereignSetup.marketing.bullets.local"),
            t("sovereignSetup.marketing.bullets.noPaywall"),
            t("sovereignSetup.marketing.bullets.donation"),
          ],
        },
        eyebrow: t("sovereignSetup.eyebrow"),
        title: t("sovereignSetup.title"),
        subtitle: t("sovereignSetup.subtitle"),
        nameLabel: t("sovereignSetup.nameLabel"),
        submit: t("sovereignSetup.submit"),
        submitting: t("sovereignSetup.submitting"),
        alreadySetUp: t("sovereignSetup.alreadySetUp"),
        errors: {
          invalidInput: t("sovereignSetup.errors.invalidInput"),
          setupFailed: t("sovereignSetup.errors.setupFailed"),
        },
      },
      pricing: {
        title: t("pricing.title"),
        subtitle: t("pricing.subtitle"),
        teaserLine: t("pricing.teaserLine"),
        trialLine: t("pricing.trialLine"),
        trustLine: t("pricing.trustLine"),
        sovereignLine: t("pricing.sovereignLine"),
        sovereignBlockTitle: t("pricing.sovereignBlockTitle"),
        sovereignBlockBody: t("pricing.sovereignBlockBody"),
        footnote: t("pricing.footnote"),
        comparisonTitle: t("pricing.comparisonTitle"),
        comparisonLabels: {
          included: t("pricing.comparisonIncluded"),
          notIncluded: t("pricing.comparisonNotIncluded"),
          coming: t("pricing.comparisonComing"),
          limited: t("pricing.comparisonLimited"),
          unlimited: t("pricing.comparisonUnlimited"),
          solo: t("pricing.comparisonSolo"),
          members: (count: number) =>
            formatMessage(t.raw("pricing.comparisonMembers"), { count }),
          aiMessages: (count: number) =>
            formatMessage(t.raw("pricing.comparisonAiMessages"), { count }),
        },
        plans: pricingPlans,
        brokerLine: t("pricing.brokerLine"),
        comparisonRows,
        anchorId: AUTH_PRICING_ANCHOR_ID,
        plansHref: AUTH_PLANS_HREF,
        welcomeHref: AUTH_PRICING_WELCOME_HREF,
        signUpHref: AUTH_PRICING_SIGN_UP_HREF,
        hrefForPage: (page: AuthMarketingPageId) =>
          authPricingHrefForPage(page),
      },
      grokPrivacy: {
        title: t("grokPrivacy.title"),
        summary: t("grokPrivacy.summary"),
        bullets: grokBullets,
        footnote: t("grokPrivacy.footnote"),
        expand: t("grokPrivacy.expand"),
      },
      oauth: {
        continueGoogle: t("oauth.continueGoogle"),
        continueApple: t("oauth.continueApple"),
        divider: t("oauth.divider"),
      },
      errors: {
        couldNotCreateAccount: t("errors.couldNotCreateAccount"),
        emailSignin: t("errors.emailSignin"),
        turnstileRequired: t("errors.turnstileRequired"),
        turnstileFailed: t("errors.turnstileFailed"),
        emailNotVerifiedCta: t("errors.emailNotVerifiedCta"),
      },
    };
  }, [t, footerFb, locale]);
}
