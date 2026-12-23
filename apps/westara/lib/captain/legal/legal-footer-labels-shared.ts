/**
 * Labels for `StandaloneLegalLinks` (outside-shell pages incl. global-error,
 * which renders without the next-intl provider).
 * Copied from `nav.legalFooter.*` in messages/<locale>.json; the test pins equality.
 */
import type { CaptainLocale } from "@/lib/i18n/config";

export {
  getOssSourceCodeUrl,
  isOssSourceLinkEnabled,
  parseOssSourceLinkEnabled,
  WESTARA_SOURCE_CODE_URL,
} from "@captain/marketing-shared";

export type LegalFooterLabels = {
  navAria: string;
  privacy: string;
  imprint: string;
  sourceCode: string;
  opensInNewTab: string;
};

export const LEGAL_FOOTER_LABELS: Record<CaptainLocale, LegalFooterLabels> = {
  en: {
    navAria: "Legal",
    privacy: "Privacy",
    imprint: "Legal notice",
    sourceCode: "Source code (AGPL-3.0)",
    opensInNewTab: "Opens in a new tab",
  },
  de: {
    navAria: "Rechtliches",
    privacy: "Datenschutz",
    imprint: "Impressum",
    sourceCode: "Quellcode (AGPL-3.0)",
    opensInNewTab: "Öffnet in neuem Tab",
  },
  es: {
    navAria: "Información legal",
    privacy: "Privacidad",
    imprint: "Aviso legal",
    sourceCode: "Código fuente (AGPL-3.0)",
    opensInNewTab: "Se abre en una pestaña nueva",
  },
  fr: {
    navAria: "Juridique",
    privacy: "Confidentialité",
    imprint: "Mentions légales",
    sourceCode: "Code source (AGPL-3.0)",
    opensInNewTab: "S’ouvre dans un nouvel onglet",
  },
  it: {
    navAria: "Informazioni legali",
    privacy: "Privacy",
    imprint: "Note legali",
    sourceCode: "Codice sorgente (AGPL-3.0)",
    opensInNewTab: "Si apre in una nuova scheda",
  },
  pt: {
    navAria: "Jurídico",
    privacy: "Privacidade",
    imprint: "Aviso legal",
    sourceCode: "Código-fonte (AGPL-3.0)",
    opensInNewTab: "Abre num novo separador",
  },
  nl: {
    navAria: "Juridisch",
    privacy: "Privacy",
    imprint: "Colofon",
    sourceCode: "Broncode (AGPL-3.0)",
    opensInNewTab: "Opent in een nieuw tabblad",
  },
  da: {
    navAria: "Juridisk",
    privacy: "Privatliv",
    imprint: "Juridiske oplysninger",
    sourceCode: "Kildekode (AGPL-3.0)",
    opensInNewTab: "Åbner i et nyt faneblad",
  },
  pl: {
    navAria: "Informacje prawne",
    privacy: "Prywatność",
    imprint: "Nota prawna",
    sourceCode: "Kod źródłowy (AGPL-3.0)",
    opensInNewTab: "Otwiera się w nowej karcie",
  },
  el: {
    navAria: "Νομικά",
    privacy: "Απόρρητο",
    imprint: "Νομικές πληροφορίες",
    sourceCode: "Πηγαίος κώδικας (AGPL-3.0)",
    opensInNewTab: "Ανοίγει σε νέα καρτέλα",
  },
  ru: {
    navAria: "Правовая информация",
    privacy: "Конфиденциальность",
    imprint: "Импрессум",
    sourceCode: "Исходный код (AGPL-3.0)",
    opensInNewTab: "Открывается в новой вкладке",
  },
};
