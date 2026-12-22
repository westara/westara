/**
 * Marketing locale catalog — EN/DE from existing modules; others from JSON.
 */

import da from "../../content/locales/da.json";
import el from "../../content/locales/el.json";
import es from "../../content/locales/es.json";
import fr from "../../content/locales/fr.json";
import it from "../../content/locales/it.json";
import nl from "../../content/locales/nl.json";
import pl from "../../content/locales/pl.json";
import pt from "../../content/locales/pt.json";
import ru from "../../content/locales/ru.json";
import { MARKETING_BRAND, MARKETING_NAV_LABELS } from "../brand-shared";
import {
  MARKETING_ACCOUNT_SOURCE_CHIPS_DE,
  MARKETING_BRAND_DE,
  MARKETING_GROK_PRIVACY_DE,
  MARKETING_HELP_UI_DE,
  MARKETING_LANDING_DE,
  MARKETING_NAV_LABELS_DE,
  MARKETING_PLANS_PAGE_DE,
} from "../landing-content-de-shared";
import {
  MARKETING_ACCOUNT_SOURCE_CHIPS,
  MARKETING_BRIDGE_PREVIEW_COPY,
  MARKETING_HOUSEHOLD_PREVIEW_COPY,
  MARKETING_LANDING,
} from "../landing-content-shared";
import type { MarketingLocale } from "../locale-shared";
import {
  MARKETING_GROK_PRIVACY,
  MARKETING_HELP_UI,
  MARKETING_PLANS_PAGE,
} from "../plans-content-shared";
import {
  type BrandStrings,
  type BridgePreviewStrings,
  buildBridgePreview,
  buildHelpUi,
  buildHouseholdPreview,
  buildNavLabels,
  buildPlansPage,
  type CookieConsentStrings,
  type GrokPrivacyStrings,
  type HelpUiStrings,
  type ImprintChromeStrings,
  type LandingStrings,
  type MarketingLocaleBundle,
  type NavLabelStrings,
  normalizeBrandStrings,
  type PlansPageStrings,
} from "./helpers";

/** Locale JSON may omit holdings* until translated — EN fills the gap. */
type RawBridgePreviewJson = Omit<
  BridgePreviewStrings,
  | "holdingsEyebrow"
  | "holdingsTitle"
  | "holdingsSubtitle"
  | "holdingsAria"
  | "holdingsOther"
> &
  Partial<
    Pick<
      BridgePreviewStrings,
      | "holdingsEyebrow"
      | "holdingsTitle"
      | "holdingsSubtitle"
      | "holdingsAria"
      | "holdingsOther"
    >
  >;

type RawLocaleJson = {
  brand: BrandStrings;
  nav: NavLabelStrings;
  landing: LandingStrings;
  accountSourceChips: [string, string, string];
  bridgePreview: RawBridgePreviewJson;
  householdPreview: {
    eyebrow: string;
    title: string;
    subtitle: string;
    caption: string;
    ariaLabel: string;
    planUsedAria: string;
    categoriesTitle: string;
    kpis: {
      income: string;
      spent: string;
      net: string;
      planUsed: string;
    };
    mood: { title: string; message: string };
    categories: {
      rent: string;
      groceries: string;
      transport: string;
      childcare: string;
    };
  };
  helpUi: HelpUiStrings;
  grokPrivacy: GrokPrivacyStrings;
  cookieConsent: CookieConsentStrings;
  imprintChrome: ImprintChromeStrings;
  plansPage: PlansPageStrings;
};

function fromJson(raw: RawLocaleJson): MarketingLocaleBundle {
  // Holdings slice is EN-first; locale JSON may omit holdings* until translated.
  const bridge: BridgePreviewStrings = {
    ...raw.bridgePreview,
    holdingsEyebrow:
      raw.bridgePreview.holdingsEyebrow ??
      MARKETING_BRIDGE_PREVIEW_COPY.holdingsEyebrow,
    holdingsTitle:
      raw.bridgePreview.holdingsTitle ??
      MARKETING_BRIDGE_PREVIEW_COPY.holdingsTitle,
    holdingsSubtitle:
      raw.bridgePreview.holdingsSubtitle ??
      MARKETING_BRIDGE_PREVIEW_COPY.holdingsSubtitle,
    holdingsAria:
      raw.bridgePreview.holdingsAria ??
      MARKETING_BRIDGE_PREVIEW_COPY.holdingsAria,
    holdingsOther:
      raw.bridgePreview.holdingsOther ??
      MARKETING_BRIDGE_PREVIEW_COPY.holdingsOther,
  };
  return {
    brand: normalizeBrandStrings(raw.brand, MARKETING_BRAND),
    nav: buildNavLabels(raw.nav),
    landing: {
      ...raw.landing,
      hero: {
        ...raw.landing.hero,
        // JSON still stores a self-host label here; homepage secondary is See plans.
        secondaryCta: MARKETING_LANDING.hero.secondaryCta,
        proofPointsAria:
          raw.landing.hero.proofPointsAria ??
          MARKETING_LANDING.hero.proofPointsAria,
        proofPoints:
          raw.landing.hero.proofPoints &&
          raw.landing.hero.proofPoints.length === 4
            ? raw.landing.hero.proofPoints
            : MARKETING_LANDING.hero.proofPoints,
        depotLine: MARKETING_LANDING.hero.depotLine,
        depotAria: MARKETING_LANDING.hero.depotAria,
      },
      // Extra locales keep proof captions; activation copy is the EN freeze.
      paths: {
        ...raw.landing.paths,
        eyebrow: MARKETING_LANDING.paths.eyebrow,
        title: MARKETING_LANDING.paths.title,
        subtitle: MARKETING_LANDING.paths.subtitle,
        steps: [
          MARKETING_LANDING.paths.steps[0],
          MARKETING_LANDING.paths.steps[1],
          MARKETING_LANDING.paths.steps[2],
        ],
        footnote: MARKETING_LANDING.paths.footnote,
        plansLink: MARKETING_LANDING.paths.plansLink,
        consoleMap: MARKETING_LANDING.paths.consoleMap,
      },
      howItWorks: {
        title: MARKETING_LANDING.howItWorks.title,
        subtitle: MARKETING_LANDING.howItWorks.subtitle,
        steps: [
          MARKETING_LANDING.howItWorks.steps[0],
          MARKETING_LANDING.howItWorks.steps[1],
          MARKETING_LANDING.howItWorks.steps[2],
        ],
      },
      // Homepage privacy freeze is EN until extra-locale JSON matches the three claims.
      privacyVault: {
        ...MARKETING_LANDING.privacyVault,
        pillars: MARKETING_LANDING.privacyVault.pillars.map((pillar) => ({
          id: pillar.id,
          title: pillar.title,
          description: pillar.description,
        })),
      },
      jobs: raw.landing.jobs ?? MARKETING_LANDING.jobs,
      features: raw.landing.features ?? MARKETING_LANDING.features,
      consoles: raw.landing.consoles ?? MARKETING_LANDING.consoles,
      deviceStage: {
        ...(raw.landing.deviceStage ?? MARKETING_LANDING.deviceStage),
        dashboard:
          raw.landing.deviceStage?.dashboard ??
          MARKETING_LANDING.deviceStage.dashboard,
        carouselAria:
          raw.landing.deviceStage?.carouselAria ??
          MARKETING_LANDING.deviceStage.carouselAria,
        slides:
          raw.landing.deviceStage?.slides ??
          MARKETING_LANDING.deviceStage.slides,
      },
      // Homepage teaser is the EN freeze; extra locales do not invent angles.
      pricingTeaser: MARKETING_LANDING.pricingTeaser,
    },
    accountSourceChips: raw.accountSourceChips,
    plansPage: buildPlansPage(raw.plansPage),
    helpUi: buildHelpUi(raw.helpUi),
    grokPrivacy: raw.grokPrivacy,
    bridgePreview: buildBridgePreview(bridge),
    householdPreview: buildHouseholdPreview({
      ...raw.householdPreview,
      kpis: {
        ...MARKETING_HOUSEHOLD_PREVIEW_COPY.kpis,
        ...raw.householdPreview.kpis,
      },
    }),
    cookieConsent: raw.cookieConsent,
    imprintChrome: raw.imprintChrome,
  };
}

const EN_NAV = {
  ...MARKETING_NAV_LABELS,
  homeBack: "← Home",
  featureColumn: "Feature",
} as const;

const DE_NAV = {
  ...MARKETING_NAV_LABELS_DE,
  homeBack: "← Start",
  featureColumn: "Funktion",
} as const;

const EN_BRIDGE = {
  ...MARKETING_BRIDGE_PREVIEW_COPY,
  netWorth: "Net worth",
  equities: "Equities",
  cash: "Cash",
  bitcoin: "Bitcoin",
} as const;

const DE_BRIDGE = {
  eyebrow: "Deine Morgen-Übersicht",
  title: "Vermögen & Anlagen",
  subtitle: "Beispieldaten — was sich über Nacht bewegt hat, an einem Ort.",
  heroMergedCaption: "Eine klare Übersicht, bevor der Tag startet.",
  ariaLabel:
    "Beispiel-Vermögensübersicht mit Muster-Aktien, Bankgeld, Bitcoin und Multiwährungs-Summen",
  heatmapAria: "Beispiel-Momentum der Positionen",
  sourcesAria: "Kontoquellen",
  allocationAria: "Beispiel-Allokation nach Anlageklasse",
  homeCurrencyBadge: "Basis EUR",
  totalLabel: "Gesamt",
  netWorth: "Vermögen",
  equities: "Aktien",
  cash: "Bargeld",
  bitcoin: "Bitcoin",
  holdingsEyebrow: "Positionen",
  holdingsTitle: "Größte Positionen",
  holdingsSubtitle: "Nach Gewicht — die größten Namen im Portfolio",
  holdingsAria: "Beispiel der größten Positionen nach Portfoliogewicht",
  holdingsOther: "Sonstige",
  allocation: {
    equity: "Aktien",
    us_equity: "US-gelistet",
    eu_equity: "Europa-gelistet",
    bitcoin: "Bitcoin",
    cash: "Konto & Bargeld",
  },
} as const;

const DE_HOUSEHOLD = {
  eyebrow: "Haushaltsausgaben",
  title: "Ausgaben diesen Monat",
  subtitle:
    "Einnahmen, Rechnungen und Alltagskosten — wie der Monat gerade läuft.",
  caption:
    "Beispielansicht — deine aktualisiert sich, sobald du Ausgaben einträgst.",
  ariaLabel:
    "Beispiel-Haushaltsbudget mit Muster-Einnahmen, Ausgaben und Kategorien",
  planUsedAria: (label: string) => `Plan genutzt: ${label}`,
  categoriesTitle: "Nach Kategorie",
  kpis: {
    income: "Einnahmen",
    spent: "Ausgegeben",
    net: "Übrig im Monat",
    planUsed: "Plan genutzt",
    planned: "Plan",
  },
  mood: {
    title: "Im Plan",
    message: "Die Ausgaben passen zu deinem Plan.",
  },
  categories: {
    rent: "Miete",
    groceries: "Lebensmittel",
    transport: "Mobilität",
    childcare: "Kita & Schule",
  },
} as const;

const EN_COOKIE: CookieConsentStrings = {
  title: "Cookies & analytics",
  body: "We use essential cookies for language and display. Optional analytics (Vercel Web Analytics & Speed Insights) run only with your consent — they help us improve the site. Details in the privacy policy.",
  acceptAll: "Accept all",
  essentialOnly: "Essential only",
  privacyLink: "Privacy",
  settingsLink: "Cookie settings",
  ariaLabel: "Cookie consent",
};

const DE_COOKIE: CookieConsentStrings = {
  title: "Cookies & Analyse",
  body: "Wir verwenden notwendige Cookies für Sprache und Darstellung. Optionale Analyse (Vercel Web Analytics & Speed Insights) nur mit Ihrer Einwilligung — die Analyse hilft uns, die Website zu verbessern. Details in der Datenschutzerklärung.",
  acceptAll: "Alle akzeptieren",
  essentialOnly: "Nur notwendige",
  privacyLink: "Datenschutz",
  settingsLink: "Cookie-Einstellungen",
  ariaLabel: "Cookie-Einwilligung",
};

const EN_IMPRINT: ImprintChromeStrings = {
  title: "Imprint",
  lead: "Legal notice pursuant to § 5 German Digital Services Act (DDG) — provider identification for Westara GbR (brand: Westara Software) (SaaS portfolio & household wealth management, Germany).",
  labels: {
    service: "Service / brand",
    operator: "Provider",
    legalForm: "Legal form",
    partners: "Managing partners (vertretungsberechtigte Gesellschafter)",
    address: "Address",
    email: "Email",
    phone: "Telephone",
    jurisdiction: "Governing law",
    contact: "Contact",
    contentResponsibility:
      "Content responsibility (§ 18(2) MStV / interstate media treaty)",
    jointLiability: "Liability of the partners",
    disputeResolution: "Dispute resolution / consumer arbitration",
  },
  phonePending:
    "[TELEFON_NUMMER] — replace with a real German telephone number before production (mandatory contact under DDG § 5; highest Abmahnung risk if missing)",
  lastUpdatedLabel: "Last updated",
  footnote:
    "Westara Software is the SaaS product brand of the partnership named above (portfolio & household wealth management, Germany). For contract, privacy, or support questions, use the contact details above or the Help page.",
};

const DE_IMPRINT: ImprintChromeStrings = {
  title: "Impressum",
  lead: "Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG) — Anbieterkennzeichnung der Westara GbR (Marke: Westara Software) (SaaS Portfolio- & Haushaltsvermögensmanagement, Deutschland).",
  labels: {
    service: "Dienst / Marke",
    operator: "Anbieter",
    legalForm: "Rechtsform",
    partners: "Vertretungsberechtigte Gesellschafter",
    address: "Anschrift",
    email: "E-Mail",
    phone: "Telefon",
    jurisdiction: "Anwendbares Recht",
    contact: "Kontakt",
    contentResponsibility: "Inhaltlich Verantwortliche (§ 18 Abs. 2 MStV)",
    jointLiability: "Haftung der Gesellschafter",
    disputeResolution: "Streitbeilegung / Verbraucherschlichtung",
  },
  phonePending:
    "[TELEFON_NUMMER] — vor Produktivbetrieb durch eine echte deutsche Rufnummer ersetzen (Pflichtangabe nach § 5 DDG; höchstes Abmahnrisiko bei Fehlen)",
  lastUpdatedLabel: "Stand",
  footnote:
    "Westara ist die Produktmarke der genannten GbR. Bei Fragen zu Vertrag, Datenschutz oder Support nutzen Sie die Kontaktwege oben oder die Hilfe-Seite.",
};

const EN_BUNDLE = {
  brand: normalizeBrandStrings(MARKETING_BRAND, MARKETING_BRAND),
  nav: EN_NAV,
  landing: MARKETING_LANDING,
  accountSourceChips: MARKETING_ACCOUNT_SOURCE_CHIPS,
  plansPage: MARKETING_PLANS_PAGE,
  helpUi: MARKETING_HELP_UI,
  grokPrivacy: MARKETING_GROK_PRIVACY,
  bridgePreview: EN_BRIDGE,
  householdPreview: MARKETING_HOUSEHOLD_PREVIEW_COPY,
  cookieConsent: EN_COOKIE,
  imprintChrome: EN_IMPRINT,
} as unknown as MarketingLocaleBundle;

const DE_BUNDLE = {
  brand: normalizeBrandStrings(MARKETING_BRAND_DE, MARKETING_BRAND),
  nav: DE_NAV,
  landing: MARKETING_LANDING_DE,
  accountSourceChips: MARKETING_ACCOUNT_SOURCE_CHIPS_DE,
  plansPage: MARKETING_PLANS_PAGE_DE,
  helpUi: MARKETING_HELP_UI_DE,
  grokPrivacy: MARKETING_GROK_PRIVACY_DE,
  bridgePreview: DE_BRIDGE,
  householdPreview: DE_HOUSEHOLD,
  cookieConsent: DE_COOKIE,
  imprintChrome: DE_IMPRINT,
} as unknown as MarketingLocaleBundle;

const EXTRA = {
  es: fromJson(es as unknown as RawLocaleJson),
  fr: fromJson(fr as unknown as RawLocaleJson),
  it: fromJson(it as unknown as RawLocaleJson),
  pt: fromJson(pt as unknown as RawLocaleJson),
  nl: fromJson(nl as unknown as RawLocaleJson),
  da: fromJson(da as unknown as RawLocaleJson),
  pl: fromJson(pl as unknown as RawLocaleJson),
  el: fromJson(el as unknown as RawLocaleJson),
  ru: fromJson(ru as unknown as RawLocaleJson),
} as const;

export const MARKETING_LOCALE_CATALOG: Record<
  MarketingLocale,
  MarketingLocaleBundle
> = {
  en: EN_BUNDLE,
  de: DE_BUNDLE,
  ...EXTRA,
};

export function getMarketingLocaleBundle(
  locale: MarketingLocale,
): MarketingLocaleBundle {
  return MARKETING_LOCALE_CATALOG[locale] ?? MARKETING_LOCALE_CATALOG.en;
}
