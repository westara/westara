/**
 * Translated long-form legal bodies (privacy, terms, imprint sections).
 * Operator fields stay tokens until fillLegalTemplate runs.
 */

import da from "../content/legal/da.json";
import el from "../content/legal/el.json";
import es from "../content/legal/es.json";
import it from "../content/legal/it.json";
import nl from "../content/legal/nl.json";
import pl from "../content/legal/pl.json";
import pt from "../content/legal/pt.json";
import type {
  MarketingLegalDoc,
  MarketingLegalOperator,
  MarketingLegalSection,
} from "./legal-content-shared";
import { fillLegalTemplate } from "./legal-locale-fill";
import type { MarketingLegalBodyLocale } from "./locale-shared";

type LegalSectionTemplate = {
  heading: string;
  body: string;
  bullets?: string[];
};

type LegalDocTemplate = {
  title: string;
  lead: string;
  lastUpdatedLabel: string;
  sections: LegalSectionTemplate[];
  footnote: string;
};

type LegalLocaleFile = {
  privacy: LegalDocTemplate;
  terms: LegalDocTemplate;
  imprintSections: LegalSectionTemplate[];
  privacyCta: string;
};

const LEGAL_LOCALE_FILES: Partial<
  Record<MarketingLegalBodyLocale, LegalLocaleFile>
> = {
  da: da as LegalLocaleFile,
  el: el as LegalLocaleFile,
  es: es as LegalLocaleFile,
  it: it as LegalLocaleFile,
  nl: nl as LegalLocaleFile,
  pl: pl as LegalLocaleFile,
  pt: pt as LegalLocaleFile,
};

function fillSection(
  section: LegalSectionTemplate,
  op: MarketingLegalOperator,
  phone: string | null,
): MarketingLegalSection {
  const filled: MarketingLegalSection = {
    heading: fillLegalTemplate(section.heading, op, phone),
    body: fillLegalTemplate(section.body, op, phone),
  };
  if (section.bullets && section.bullets.length > 0) {
    filled.bullets = section.bullets.map((bullet) =>
      fillLegalTemplate(bullet, op, phone),
    );
  }
  return filled;
}

function fillDoc(
  doc: LegalDocTemplate,
  op: MarketingLegalOperator,
  phone: string | null,
): MarketingLegalDoc {
  return {
    title: fillLegalTemplate(doc.title, op, phone),
    lead: fillLegalTemplate(doc.lead, op, phone),
    lastUpdatedLabel: fillLegalTemplate(doc.lastUpdatedLabel, op, phone),
    sections: doc.sections.map((section) => fillSection(section, op, phone)),
    footnote: fillLegalTemplate(doc.footnote, op, phone),
  };
}

export function marketingPrivacyFromLocale(
  locale: MarketingLegalBodyLocale,
  op: MarketingLegalOperator,
  phone: string | null,
): MarketingLegalDoc | null {
  const file = LEGAL_LOCALE_FILES[locale];
  if (!file) return null;
  return fillDoc(file.privacy, op, phone);
}

export function marketingTermsFromLocale(
  locale: MarketingLegalBodyLocale,
  op: MarketingLegalOperator,
  phone: string | null,
): MarketingLegalDoc | null {
  const file = LEGAL_LOCALE_FILES[locale];
  if (!file) return null;
  return fillDoc(file.terms, op, phone);
}

export function imprintBodiesForLocale(
  locale: MarketingLegalBodyLocale,
  op: MarketingLegalOperator,
): MarketingLegalSection[] | null {
  const file = LEGAL_LOCALE_FILES[locale];
  if (!file) return null;
  return file.imprintSections.map((section) => fillSection(section, op, null));
}

export function privacyCtaFromLocale(
  locale: MarketingLegalBodyLocale | string,
): string | null {
  if (
    locale !== "da" &&
    locale !== "el" &&
    locale !== "es" &&
    locale !== "it" &&
    locale !== "nl" &&
    locale !== "pl" &&
    locale !== "pt"
  ) {
    return null;
  }
  return LEGAL_LOCALE_FILES[locale]?.privacyCta ?? null;
}
