/**
 * Public changelog. The JSON file keeps sources for authors.
 * Readers only receive the whitelist from getChangelogEntries.
 */
import changelogFile from "../content/changelog.json";
import { marketingPublicPath } from "./locale-path-shared";
import { joinOriginPath } from "./origins-shared";

export const CHANGELOG_LOCALES = [
  "de",
  "en",
  "ru",
  "da",
  "el",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
] as const;

export type ChangelogLocale = (typeof CHANGELOG_LOCALES)[number];

const DATE_LOCALE: Record<ChangelogLocale, string> = {
  de: "de-DE",
  en: "en-GB",
  ru: "ru-RU",
  da: "da-DK",
  el: "el-GR",
  es: "es-ES",
  fr: "fr-FR",
  it: "it-IT",
  nl: "nl-NL",
  pl: "pl-PL",
  pt: "pt-PT",
};

export const CHANGELOG_GROUP_IDS = ["neu", "verbessert", "behoben"] as const;
export type ChangelogGroupId = (typeof CHANGELOG_GROUP_IDS)[number];

export const CHANGELOG_AREA_IDS = [
  "haushalt",
  "vermoegen",
  "import",
  "sicherheit",
  "sprachen",
] as const;
export type ChangelogAreaId = (typeof CHANGELOG_AREA_IDS)[number];

export const CHANGELOG_PLAN_IDS = ["free", "solo", "family"] as const;
export type ChangelogPlanId = (typeof CHANGELOG_PLAN_IDS)[number];

export type ChangelogLabel = { id: string; label: string };

export type ChangelogItem = {
  text: string;
  plans?: ChangelogLabel[];
};

export type ChangelogGroup = {
  id: ChangelogGroupId;
  label: string;
  items: ChangelogItem[];
};

export type ChangelogView = {
  id: string;
  date: string;
  dateLabel: string;
  headline: string;
  summary: string;
  groups: ChangelogGroup[];
  areas: ChangelogLabel[];
  plans: ChangelogLabel[];
  link?: {
    /** Product-app path; resolved against the product origin. */
    app?: string;
    /** Marketing-site path; resolved against the marketing origin (www). */
    web?: string;
  };
  /** Optional reader note under the bullets. Omitted when the entry has none. */
  footnote?: string;
};

export type ChangelogPageCopy = {
  metaTitle: string;
  metaDescription: string;
  h1: string;
  subline: string;
  updatedTemplate: string;
  filterAll: string;
  filtersAria: string;
  view: string;
  listAria: string;
  empty: string;
  productLink: string;
};

const GROUP_LABELS: Record<
  ChangelogLocale,
  Record<ChangelogGroupId, string>
> = {
  de: { neu: "Neu", verbessert: "Verbessert", behoben: "Behoben" },
  en: { neu: "New", verbessert: "Improved", behoben: "Fixed" },
  ru: { neu: "Новое", verbessert: "Улучшено", behoben: "Исправлено" },
  da: { neu: "Nyt", verbessert: "Forbedret", behoben: "Rettet" },
  el: { neu: "Νέο", verbessert: "Βελτιωμένο", behoben: "Διορθώθηκε" },
  es: { neu: "Nuevo", verbessert: "Mejorado", behoben: "Corregido" },
  fr: { neu: "Nouveau", verbessert: "Amélioré", behoben: "Corrigé" },
  it: { neu: "Nuovo", verbessert: "Migliorato", behoben: "Corretto" },
  nl: { neu: "Nieuw", verbessert: "Verbeterd", behoben: "Opgelost" },
  pl: { neu: "Nowe", verbessert: "Ulepszone", behoben: "Naprawione" },
  pt: { neu: "Novo", verbessert: "Melhorado", behoben: "Corrigido" },
};

const AREA_LABELS: Record<ChangelogLocale, Record<ChangelogAreaId, string>> = {
  de: {
    haushalt: "Haushalt",
    vermoegen: "Vermögen",
    import: "Import",
    sicherheit: "Sicherheit & Datenschutz",
    sprachen: "Sprachen",
  },
  en: {
    haushalt: "Household",
    vermoegen: "Wealth",
    import: "Import",
    sicherheit: "Security & privacy",
    sprachen: "Languages",
  },
  ru: {
    haushalt: "Дом",
    vermoegen: "Капитал",
    import: "Импорт",
    sicherheit: "Безопасность и конфиденциальность",
    sprachen: "Языки",
  },
  da: {
    haushalt: "Husstand",
    vermoegen: "Formue",
    import: "Import",
    sicherheit: "Sikkerhed og privatliv",
    sprachen: "Sprog",
  },
  el: {
    haushalt: "Νοικοκυριό",
    vermoegen: "Περιουσία",
    import: "Εισαγωγή",
    sicherheit: "Ασφάλεια και απόρρητο",
    sprachen: "Γλώσσες",
  },
  es: {
    haushalt: "Hogar",
    vermoegen: "Patrimonio",
    import: "Importación",
    sicherheit: "Seguridad y privacidad",
    sprachen: "Idiomas",
  },
  fr: {
    haushalt: "Foyer",
    vermoegen: "Patrimoine",
    import: "Importation",
    sicherheit: "Sécurité et confidentialité",
    sprachen: "Langues",
  },
  it: {
    haushalt: "Casa",
    vermoegen: "Patrimonio",
    import: "Importazione",
    sicherheit: "Sicurezza e privacy",
    sprachen: "Lingue",
  },
  nl: {
    haushalt: "Huishouden",
    vermoegen: "Vermogen",
    import: "Import",
    sicherheit: "Beveiliging en privacy",
    sprachen: "Talen",
  },
  pl: {
    haushalt: "Dom",
    vermoegen: "Majątek",
    import: "Import",
    sicherheit: "Bezpieczeństwo i prywatność",
    sprachen: "Języki",
  },
  pt: {
    haushalt: "Agregado",
    vermoegen: "Património",
    import: "Importação",
    sicherheit: "Segurança e privacidade",
    sprachen: "Idiomas",
  },
};

const PLAN_LABELS: Record<ChangelogLocale, Record<ChangelogPlanId, string>> = {
  de: { free: "Kostenlos", solo: "Solo", family: "Familie" },
  en: { free: "Free", solo: "Solo", family: "Family" },
  ru: { free: "Бесплатно", solo: "Solo", family: "Семья" },
  da: { free: "Gratis", solo: "Solo", family: "Familie" },
  el: { free: "Δωρεάν", solo: "Solo", family: "Οικογένεια" },
  es: { free: "Gratis", solo: "Solo", family: "Familia" },
  fr: { free: "Gratuit", solo: "Solo", family: "Famille" },
  it: { free: "Gratis", solo: "Solo", family: "Famiglia" },
  nl: { free: "Gratis", solo: "Solo", family: "Gezin" },
  pl: { free: "Za darmo", solo: "Solo", family: "Rodzina" },
  pt: { free: "Grátis", solo: "Solo", family: "Família" },
};

const PAGE: Record<ChangelogLocale, ChangelogPageCopy> = {
  de: {
    metaTitle: "Neu bei Westara",
    metaDescription:
      "Was wir zuletzt verbessert haben. Nur Funktionen, die heute live sind.",
    h1: "Neu bei Westara",
    subline:
      "Was wir zuletzt verbessert haben. Nur Funktionen, die heute live sind.",
    updatedTemplate: "Zuletzt aktualisiert {date}",
    filterAll: "Alle",
    filtersAria: "Bereiche",
    view: "Ansehen",
    listAria: "Letzte Änderungen",
    empty: "Bald mehr.",
    productLink: "Neu im Produkt",
  },
  en: {
    metaTitle: "What's new at Westara",
    metaDescription:
      "What we improved lately. Only features that are live today.",
    h1: "What's new at Westara",
    subline: "What we improved lately. Only features that are live today.",
    updatedTemplate: "Last updated {date}",
    filterAll: "All",
    filtersAria: "Areas",
    view: "View",
    listAria: "Recent changes",
    empty: "More soon.",
    productLink: "What's new in the product",
  },
  ru: {
    metaTitle: "Что нового в Westara",
    metaDescription:
      "Что мы улучшили в последнее время. Только функции, которые работают сегодня.",
    h1: "Что нового в Westara",
    subline:
      "Что мы улучшили в последнее время. Только функции, которые работают сегодня.",
    updatedTemplate: "Последнее обновление {date}",
    filterAll: "Все",
    filtersAria: "Области",
    view: "Открыть",
    listAria: "Последние изменения",
    empty: "Скоро ещё.",
    productLink: "Новое в продукте",
  },
  da: {
    metaTitle: "Nyt hos Westara",
    metaDescription:
      "Hvad vi senest har forbedret. Kun funktioner, der er live i dag.",
    h1: "Nyt hos Westara",
    subline: "Hvad vi senest har forbedret. Kun funktioner, der er live i dag.",
    updatedTemplate: "Senest opdateret {date}",
    filterAll: "Alle",
    filtersAria: "Områder",
    view: "Se",
    listAria: "Seneste ændringer",
    empty: "Snart mere.",
    productLink: "Nyt i produktet",
  },
  el: {
    metaTitle: "Νέα στη Westara",
    metaDescription:
      "Τι βελτιώσαμε τελευταία. Μόνο λειτουργίες που είναι ενεργές σήμερα.",
    h1: "Νέα στη Westara",
    subline:
      "Τι βελτιώσαμε τελευταία. Μόνο λειτουργίες που είναι ενεργές σήμερα.",
    updatedTemplate: "Τελευταία ενημέρωση {date}",
    filterAll: "Όλα",
    filtersAria: "Περιοχές",
    view: "Προβολή",
    listAria: "Πρόσφατες αλλαγές",
    empty: "Σύντομα περισσότερα.",
    productLink: "Νέα στο προϊόν",
  },
  es: {
    metaTitle: "Novedades en Westara",
    metaDescription:
      "Lo que hemos mejorado últimamente. Solo funciones que están activas hoy.",
    h1: "Novedades en Westara",
    subline:
      "Lo que hemos mejorado últimamente. Solo funciones que están activas hoy.",
    updatedTemplate: "Última actualización {date}",
    filterAll: "Todas",
    filtersAria: "Áreas",
    view: "Ver",
    listAria: "Cambios recientes",
    empty: "Pronto habrá más.",
    productLink: "Novedades en el producto",
  },
  fr: {
    metaTitle: "Nouveautés chez Westara",
    metaDescription:
      "Ce que nous avons amélioré dernièrement. Seulement des fonctions qui sont en ligne aujourd'hui.",
    h1: "Nouveautés chez Westara",
    subline:
      "Ce que nous avons amélioré dernièrement. Seulement des fonctions qui sont en ligne aujourd'hui.",
    updatedTemplate: "Dernière mise à jour {date}",
    filterAll: "Toutes",
    filtersAria: "Domaines",
    view: "Voir",
    listAria: "Changements récents",
    empty: "Bientôt davantage.",
    productLink: "Nouveautés dans le produit",
  },
  it: {
    metaTitle: "Novità in Westara",
    metaDescription:
      "Che cosa abbiamo migliorato di recente. Solo funzioni attive oggi.",
    h1: "Novità in Westara",
    subline:
      "Che cosa abbiamo migliorato di recente. Solo funzioni attive oggi.",
    updatedTemplate: "Ultimo aggiornamento {date}",
    filterAll: "Tutte",
    filtersAria: "Aree",
    view: "Visualizza",
    listAria: "Modifiche recenti",
    empty: "Presto altro.",
    productLink: "Novità nel prodotto",
  },
  nl: {
    metaTitle: "Nieuw bij Westara",
    metaDescription:
      "Wat we de laatste tijd hebben verbeterd. Alleen functies die vandaag live zijn.",
    h1: "Nieuw bij Westara",
    subline:
      "Wat we de laatste tijd hebben verbeterd. Alleen functies die vandaag live zijn.",
    updatedTemplate: "Laatst bijgewerkt {date}",
    filterAll: "Alle",
    filtersAria: "Gebieden",
    view: "Bekijken",
    listAria: "Recente wijzigingen",
    empty: "Binnenkort meer.",
    productLink: "Nieuw in het product",
  },
  pl: {
    metaTitle: "Nowości w Westara",
    metaDescription:
      "Co ostatnio poprawiliśmy. Tylko funkcje, które działają dziś.",
    h1: "Nowości w Westara",
    subline: "Co ostatnio poprawiliśmy. Tylko funkcje, które działają dziś.",
    updatedTemplate: "Ostatnia aktualizacja {date}",
    filterAll: "Wszystkie",
    filtersAria: "Obszary",
    view: "Zobacz",
    listAria: "Ostatnie zmiany",
    empty: "Wkrótce więcej.",
    productLink: "Nowości w produkcie",
  },
  pt: {
    metaTitle: "Novidades na Westara",
    metaDescription:
      "O que melhorámos recentemente. Apenas funções que estão ativas hoje.",
    h1: "Novidades na Westara",
    subline:
      "O que melhorámos recentemente. Apenas funções que estão ativas hoje.",
    updatedTemplate: "Última atualização {date}",
    filterAll: "Todos",
    filtersAria: "Áreas",
    view: "Ver",
    listAria: "Alterações recentes",
    empty: "Em breve, mais.",
    productLink: "Novidades no produto",
  },
};

function writtenLocale(locale: string): ChangelogLocale {
  return (CHANGELOG_LOCALES as readonly string[]).includes(locale)
    ? (locale as ChangelogLocale)
    : "en";
}

function localized(value: unknown, locale: ChangelogLocale): string {
  if (!value || typeof value !== "object") return "";
  const record = value as Record<string, unknown>;
  const preferred = record[locale];
  if (typeof preferred === "string" && preferred.trim()) return preferred;
  const fallback = record.en;
  return typeof fallback === "string" ? fallback : "";
}

function isPlanId(value: unknown): value is ChangelogPlanId {
  return value === "free" || value === "solo" || value === "family";
}

function isAreaId(value: unknown): value is ChangelogAreaId {
  return (CHANGELOG_AREA_IDS as readonly string[]).includes(String(value));
}

function mapPlans(value: unknown, locale: ChangelogLocale): ChangelogLabel[] {
  if (!Array.isArray(value)) return [];
  const labels: ChangelogLabel[] = [];
  for (const id of value) {
    if (!isPlanId(id)) continue;
    labels.push({ id, label: PLAN_LABELS[locale][id] });
  }
  return labels;
}

function formatDate(isoDate: string, locale: ChangelogLocale): string {
  try {
    return new Intl.DateTimeFormat(DATE_LOCALE[locale], {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${isoDate}T00:00:00Z`));
  } catch {
    return isoDate;
  }
}

export function formatChangelogMonth(isoDate: string, locale: string): string {
  const lang = writtenLocale(locale);
  const month = isoDate.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) return "";
  try {
    return new Intl.DateTimeFormat(DATE_LOCALE[lang], {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${month}-01T00:00:00Z`));
  } catch {
    return month;
  }
}

function mapEntry(
  value: unknown,
  locale: ChangelogLocale,
): ChangelogView | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Record<string, unknown>;
  if (typeof entry.id !== "string" || !entry.id.trim()) return null;
  if (
    typeof entry.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)
  ) {
    return null;
  }
  const headline = localized(entry.headline, locale);
  const summary = localized(entry.summary, locale);
  if (!headline.trim() || !summary.trim()) return null;

  const groups: ChangelogGroup[] = [];
  const bullets =
    entry.bullets && typeof entry.bullets === "object"
      ? (entry.bullets as Record<string, unknown>)
      : {};
  for (const id of CHANGELOG_GROUP_IDS) {
    const rawItems = bullets[id];
    if (!Array.isArray(rawItems)) continue;
    const items: ChangelogItem[] = [];
    for (const raw of rawItems) {
      const text = localized(raw, locale);
      if (!text.trim()) continue;
      const plans = mapPlans(
        raw && typeof raw === "object"
          ? (raw as { plans?: unknown }).plans
          : undefined,
        locale,
      );
      items.push(plans.length > 0 ? { text, plans } : { text });
    }
    if (items.length === 0) continue;
    groups.push({ id, label: GROUP_LABELS[locale][id], items });
  }

  const areas: ChangelogLabel[] = [];
  if (Array.isArray(entry.areas)) {
    for (const id of entry.areas) {
      if (!isAreaId(id)) continue;
      areas.push({ id, label: AREA_LABELS[locale][id] });
    }
  }

  const plans = mapPlans(entry.plans, locale);
  const rawLink =
    entry.link && typeof entry.link === "object"
      ? (entry.link as { app?: unknown; web?: unknown })
      : undefined;
  const linkApp =
    rawLink && typeof rawLink.app === "string" ? rawLink.app : undefined;
  const linkWeb =
    rawLink && typeof rawLink.web === "string" ? rawLink.web : undefined;
  const view: ChangelogView = {
    id: entry.id,
    date: entry.date,
    dateLabel: formatDate(entry.date, locale),
    headline,
    summary,
    groups,
    areas,
    plans,
  };
  const link: NonNullable<ChangelogView["link"]> = {};
  if (typeof linkApp === "string" && linkApp.startsWith("/")) {
    link.app = linkApp;
  }
  if (typeof linkWeb === "string" && linkWeb.startsWith("/")) {
    link.web = linkWeb;
  }
  if (link.app || link.web) {
    view.link = link;
  }
  const footnote = localized(entry.footnote, locale).trim();
  if (footnote) view.footnote = footnote;
  return view;
}

/**
 * Resolve a changelog CTA href.
 * `link.web` → marketing origin (www); `link.app` → product origin (app).
 * Prefer `web` when both are set.
 */
export function resolveChangelogViewHref(
  link: ChangelogView["link"] | undefined,
  origins: {
    productOrigin: string;
    marketingOrigin: string;
    locale?: string;
  },
): string | undefined {
  if (!link) return undefined;
  if (typeof link.web === "string" && link.web.startsWith("/")) {
    const path = origins.locale
      ? marketingPublicPath(link.web, origins.locale)
      : link.web;
    return joinOriginPath(origins.marketingOrigin, path);
  }
  if (typeof link.app === "string" && link.app.startsWith("/")) {
    return joinOriginPath(origins.productOrigin, link.app);
  }
  return undefined;
}

/** Whitelist mapper. Empty or unreadable input returns []. */
export function readChangelogEntries(
  source: unknown,
  locale: string,
  limit?: number,
): ChangelogView[] {
  try {
    const lang = writtenLocale(locale);
    const entries =
      source &&
      typeof source === "object" &&
      Array.isArray((source as { entries?: unknown }).entries)
        ? (source as { entries: unknown[] }).entries
        : [];
    const mapped: ChangelogView[] = [];
    for (const entry of entries) {
      const view = mapEntry(entry, lang);
      if (view) mapped.push(view);
    }
    mapped.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    if (typeof limit === "number" && Number.isFinite(limit)) {
      return mapped.slice(0, Math.max(0, Math.floor(limit)));
    }
    return mapped;
  } catch {
    return [];
  }
}

export function getChangelogEntries(
  locale: string,
  limit?: number,
): ChangelogView[] {
  return readChangelogEntries(changelogFile, locale, limit);
}

/** Raw public file, including author-only fields such as `sources`. */
export function getPublicChangelogSource(): unknown {
  return changelogFile;
}

export function getChangelogLastUpdated(locale: string): string {
  return getChangelogEntries(locale)[0]?.dateLabel ?? "";
}

export function getChangelogLatestDate(): string {
  return getChangelogEntries("en")[0]?.date ?? "";
}

export function getChangelogPage(locale: string): ChangelogPageCopy {
  return PAGE[writtenLocale(locale)];
}

export function formatChangelogUpdated(locale: string): string {
  const page = getChangelogPage(locale);
  return page.updatedTemplate.replace(
    "{date}",
    getChangelogLastUpdated(locale),
  );
}
