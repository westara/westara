/**
 * Hidden testimonial slot. The home page renders
 * NOTHING until a real, approved entry is added to `MARKETING_TESTIMONIALS`
 * and `MARKETING_TESTIMONIALS_AS_OF` is set. Never add placeholder, sample or
 * example entries, not even temporarily.
 *
 * Fields follow Legal: /workspace/legal/testimonials-consent-and-disclosure.md
 * (§1 consent form, §2 §5b(3) UWG disclosure, §3.2 per-quote label, §4 rules)
 * and the Datenschutz draft, Ziffer 22 (Erfahrungsberichte). Friends-and-family
 * beta users only; no staff, freelancers or investors; no star ratings or
 * counts built from these quotes.
 *
 * Disclosure text: DE and EN are Legal's final wording; DE without gender
 * forms (Gründer, Mitarbeiter, Investoren) at Marco's request of 2026-12-19,
 * pending Legal's OK of that edit. RU is Legal's wording
 * of 2026-10-02 (translation check §1b). Every other locale shows the EN
 * disclosure and label (no machine translation of legal copy).
 */
import type { MarketingLocale } from "./locale-shared";

type TestimonialQuoteLang = "de" | "en" | "ru";

export type MarketingTestimonialRelationship = "family" | "friends";

export type MarketingTestimonial = {
  id: string;
  /** Verbatim and approved by the person (typo fixes / approved cuts only). */
  quote: string;
  /** Language of the text in `quote`. */
  quoteLang: TestimonialQuoteLang;
  /** An approved translation of a German original; the label says so. */
  translatedFromGerman: boolean;
  /** Name in the form the person chose on the consent form. */
  displayName: string;
  nameForm: "full" | "first-name-initial" | "initials";
  /** Optional, only if ticked on the consent form. */
  city?: string;
  /** Disclosed on the label: family or friends of the founders. */
  relationship: MarketingTestimonialRelationship;
  /** "YYYY-MM": real own-account use of the beta since (usage check). */
  usingSince: string;
  /** "YYYY-MM": month of the quote. */
  quotedOn: string;
  /** Legal: nobody is rewarded for a quote. Must stay `false`. */
  paidForQuote: false;
  /**
   * Benefit beyond the public offer (e.g. a free plan period), named
   * concretely per language and shown on the label; `null` when none.
   */
  benefit: Record<TestimonialQuoteLang, string> | null;
  /** Internal record — never rendered. */
  consent: {
    /** Reference to the archived consent e-mail / form. */
    recordId: string;
    /** "YYYY-MM-DD" the consent was given. */
    date: string;
    /** "YYYY-MM-DD" if withdrawn; a withdrawn entry is never shown. */
    withdrawnOn?: string;
  };
  /** Internal record — never rendered. Own account, own data, ≥ min weeks. */
  usageCheck: {
    /** "YYYY-MM-DD" of the documented check. */
    date: string;
    passed: boolean;
  };
};

/** Real, approved entries only. Empty = the slot renders nothing. */
export const MARKETING_TESTIMONIALS: readonly MarketingTestimonial[] = [];

/** Disclosure "Stand" date ("YYYY-MM-DD"); required before anything shows. */
export const MARKETING_TESTIMONIALS_AS_OF: string | null = null;

/**
 * Quote slot on /plans. Off until Marketing supplies consented quotes.
 * While false, the plans placeholder renders no element and no text.
 */
export const MARKETING_TESTIMONIALS_ENABLED = false;

/** Legal's "[4 Wochen]" minimum use; change only with the internal check rule. */
export const MARKETING_TESTIMONIALS_MIN_USE_WEEKS = 4;

type DisclosureLang = "de" | "en" | "ru";

const DATE_LOCALE: Record<DisclosureLang, string> = {
  de: "de-DE",
  en: "en-GB",
  ru: "ru-RU",
};

const COPY: Record<
  DisclosureLang,
  {
    heading: string;
    disclosureLead: string;
    disclosure: (weeks: number, asOf: string) => string;
    since: string;
    relationship: Record<MarketingTestimonialRelationship, string>;
    quoted: string;
    benefit: string;
  }
> = {
  de: {
    heading: "Stimmen aus unserem persönlichen Umfeld",
    disclosureLead: "Über diese Stimmen:",
    disclosure: (weeks, asOf) =>
      `Die Zitate stammen von Menschen aus dem persönlichen Umfeld der Gründer Olga und Marco Graf, also aus Familie und Freundeskreis, die Westara in der Beta selbst nutzen. Es sind keine unabhängigen Kundenbewertungen. Wir haben die Zitate selbst ausgewählt; die Auswahl ist nicht repräsentativ. Vor der Veröffentlichung prüfen wir anhand unserer Kontodaten, dass die Person ein eigenes Westara-Konto hat und es seit mindestens ${weeks} Wochen mit eigenen Daten nutzt, und wir dokumentieren diese Prüfung. Die Zitate sind wörtlich und von der Person freigegeben; geändert sind höchstens Tippfehler oder Kürzungen, denen sie zugestimmt hat. Für ein Zitat gibt es keine Gegenleistung. Hat eine Person einen Vorteil erhalten, der über unser allgemeines Angebot hinausgeht, steht er direkt beim Zitat. Mitarbeiter, freie Mitarbeiter und Investoren zitieren wir nicht. Stand: ${asOf}.`,
    since: "nutzt die Westara-Beta seit",
    relationship: {
      family: "aus der Familie der Gründer",
      friends: "aus dem Freundeskreis der Gründer",
    },
    quoted: "Zitat vom",
    benefit: "erhielt",
  },
  en: {
    heading: "Voices from our personal circle",
    disclosureLead: "About these voices:",
    disclosure: (weeks, asOf) =>
      `These quotes come from people in the personal circle of the founders Olga and Marco Graf (family and friends) who use the Westara beta themselves. They are not independent customer reviews. We chose the quotes ourselves; the selection is not representative. Before publishing, we use our account data to check that each person has their own Westara account and has used it with their own data for at least ${weeks} weeks, and we document this check. Quotes are verbatim and approved by the person; at most, typos are fixed or the quote is shortened with their approval. Nobody is rewarded for a quote. If a person received a benefit beyond our public offer, it is shown next to their quote. We don't quote staff, freelancers or investors. As of: ${asOf}.`,
    since: "using the Westara beta since",
    relationship: {
      family: "family member of the founders",
      friends: "friend of the founders",
    },
    quoted: "quoted",
    benefit: "received",
  },
  ru: {
    heading: "Мнения людей из нашего личного окружения",
    disclosureLead: "Об этих высказываниях:",
    disclosure: (weeks, asOf) =>
      `Цитаты принадлежат людям из личного окружения основателей Westara Ольги и Марко Граф — членам семьи и друзьям, которые сами пользуются бета-версией Westara. Эти высказывания не являются независимыми отзывами клиентов. Цитаты мы отобрали сами; подборка не является репрезентативной. Перед публикацией мы по нашим данным об аккаунтах проверяем, что у человека есть собственный аккаунт Westara и он уже не менее ${weeks} недель ведёт в нём собственные данные, и документируем эту проверку. Цитаты приводятся дословно и одобрены их авторами; мы лишь исправляем опечатки или сокращаем текст, если автор с этим согласен. За цитаты не предоставляется никакое вознаграждение или иная выгода. Если человек получил льготу сверх нашего общедоступного предложения, она указана непосредственно у его цитаты. Сотрудников, внештатных сотрудников и инвесторов мы не цитируем. По состоянию на: ${asOf}.`,
    since: "пользуется бета-версией Westara с",
    relationship: {
      family: "из семьи основателей",
      friends: "из круга друзей основателей",
    },
    quoted: "дата цитаты:",
    benefit: "льгота:",
  },
};

const disclosureLang = (locale: MarketingLocale): DisclosureLang =>
  locale === "de" ? "de" : locale === "ru" ? "ru" : "en";

/** Legal's section heading, for the /start layout placeholder (no entries). */
export function marketingTestimonialsHeading(locale: MarketingLocale): string {
  return COPY[disclosureLang(locale)].heading;
}

/** Legal's per-quote relationship label („aus der Familie der Gründer“). */
export function marketingTestimonialRelationshipLabel(
  locale: MarketingLocale,
  relationship: MarketingTestimonialRelationship,
): string {
  return COPY[disclosureLang(locale)].relationship[relationship];
}

const YEAR_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Entries that may be shown: consented, not withdrawn, usage check passed. */
export function publishableMarketingTestimonials(
  entries: readonly MarketingTestimonial[],
): MarketingTestimonial[] {
  return entries.filter(
    (e) =>
      e.paidForQuote === false &&
      e.quote.trim() !== "" &&
      e.displayName.trim() !== "" &&
      e.consent.recordId.trim() !== "" &&
      ISO_DATE.test(e.consent.date) &&
      !e.consent.withdrawnOn &&
      e.usageCheck.passed &&
      ISO_DATE.test(e.usageCheck.date) &&
      YEAR_MONTH.test(e.usingSince) &&
      YEAR_MONTH.test(e.quotedOn),
  );
}

export type MarketingTestimonialsBlock = {
  heading: string;
  disclosureLead: string;
  disclosure: string;
  items: { id: string; quote: string; quoteLang: string; label: string }[];
};

const RU_MONTHS_GENITIVE = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
] as const;

function monthYear(ym: string, lang: DisclosureLang): string {
  return new Intl.DateTimeFormat(DATE_LOCALE[lang], {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${ym}-01T00:00:00Z`));
}

/** «с марта 2026 г.» — Russian «с» takes the genitive, which Intl does not return. */
function sinceMonthYear(ym: string, lang: DisclosureLang): string {
  if (lang !== "ru") return monthYear(ym, lang);
  const [y, m] = ym.split("-");
  return `${RU_MONTHS_GENITIVE[Number(m) - 1]} ${y} г.`;
}

/**
 * View model for the home slot; `null` (render nothing) when there is no
 * publishable entry or no disclosure date.
 */
export function buildMarketingTestimonialsBlock(
  locale: MarketingLocale,
  entries: readonly MarketingTestimonial[] = MARKETING_TESTIMONIALS,
  asOf: string | null = MARKETING_TESTIMONIALS_AS_OF,
): MarketingTestimonialsBlock | null {
  const items = publishableMarketingTestimonials(entries);
  if (items.length === 0 || !asOf || !ISO_DATE.test(asOf)) return null;
  const lang: DisclosureLang =
    locale === "de" ? "de" : locale === "ru" ? "ru" : "en";
  const c = COPY[lang];
  const asOfLabel = new Intl.DateTimeFormat(DATE_LOCALE[lang], {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${asOf}T00:00:00Z`));
  return {
    heading: c.heading,
    disclosureLead: c.disclosureLead,
    disclosure: c.disclosure(MARKETING_TESTIMONIALS_MIN_USE_WEEKS, asOfLabel),
    items: items.map((e) => {
      const name = e.city ? `${e.displayName}, ${e.city}` : e.displayName;
      const parts = [
        name,
        `${c.since} ${sinceMonthYear(e.usingSince, lang)}`,
        c.relationship[e.relationship],
        `${c.quoted} ${monthYear(e.quotedOn, lang)}`,
      ];
      const benefit = e.benefit?.[lang];
      if (benefit) parts.push(`${c.benefit} ${benefit}`);
      if (e.translatedFromGerman && lang !== "de") {
        parts.push(
          lang === "ru" ? "(перевод с немецкого)" : "(translated from German)",
        );
      }
      return {
        id: e.id,
        quote: e.quote,
        quoteLang: e.quoteLang,
        label: parts.join(" · "),
      };
    }),
  };
}
