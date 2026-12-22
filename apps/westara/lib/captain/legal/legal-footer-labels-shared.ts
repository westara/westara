/**
 * Labels for `StandaloneLegalLinks` (outside-shell pages incl. global-error,
 * which renders without the next-intl provider).
 * Copied from `nav.legalFooter.*` in messages/<locale>.json; the test pins equality.
 */
import type { CaptainLocale } from "@/lib/i18n/config";

export type LegalFooterLabels = {
  navAria: string;
  privacy: string;
  imprint: string;
  opensInNewTab: string;
};

export const LEGAL_FOOTER_LABELS: Record<CaptainLocale, LegalFooterLabels> = {
  en: {
    navAria: "Legal",
    privacy: "Privacy",
    imprint: "Legal notice",
    opensInNewTab: "Opens in a new tab",
  },
  de: {
    navAria: "Rechtliches",
    privacy: "Datenschutz",
    imprint: "Impressum",
    opensInNewTab: "Öffnet in neuem Tab",
  },
  es: {
    navAria: "Información legal",
    privacy: "Privacidad",
    imprint: "Aviso legal",
    opensInNewTab: "Se abre en una pestaña nueva",
  },
  fr: {
    navAria: "Juridique",
    privacy: "Confidentialité",
    imprint: "Mentions légales",
    opensInNewTab: "S’ouvre dans un nouvel onglet",
  },
  it: {
    navAria: "Informazioni legali",
    privacy: "Privacy",
    imprint: "Note legali",
    opensInNewTab: "Si apre in una nuova scheda",
  },
  pt: {
    navAria: "Jurídico",
    privacy: "Privacidade",
    imprint: "Aviso legal",
    opensInNewTab: "Abre num novo separador",
  },
  nl: {
    navAria: "Juridisch",
    privacy: "Privacy",
    imprint: "Colofon",
    opensInNewTab: "Opent in een nieuw tabblad",
  },
  da: {
    navAria: "Juridisk",
    privacy: "Privatliv",
    imprint: "Juridiske oplysninger",
    opensInNewTab: "Åbner i et nyt faneblad",
  },
  pl: {
    navAria: "Informacje prawne",
    privacy: "Prywatność",
    imprint: "Nota prawna",
    opensInNewTab: "Otwiera się w nowej karcie",
  },
  el: {
    navAria: "Νομικά",
    privacy: "Απόρρητο",
    imprint: "Νομικές πληροφορίες",
    opensInNewTab: "Ανοίγει σε νέα καρτέλα",
  },
  ru: {
    navAria: "Правовая информация",
    privacy: "Конфиденциальность",
    imprint: "Импрессум",
    opensInNewTab: "Открывается в новой вкладке",
  },
};
