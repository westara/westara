/**
 * Legal page copy (EN/DE/FR/RU) + operator identity.
 * Operator defaults: Westara GbR, Inhaber Marco Graf und Olga Graf (Frankfurt).
 * Live identity is the Ops record (`/ops/legal` → Identity). Catalog
 * defaults apply only when that row is missing or the product API is down.
 *
 * Not a substitute for counsel sign-off. Texts aim for conservative
 * best-practice under DDG § 5, DSGVO Art. 13/14/28/33/34/46, TDDDG § 25,
 * PAngV, BGB § 356 Abs. 5, and B2C AGB/Widerruf expectations (as of 2026-08).
 *
 * FINAL LAWYER REVIEW IS MANDATORY before production processing of real
 * household financial / bank / portfolio data.
 *
 * Phone is optional. Empty, placeholder, and the documented example number are
 * omitted from public pages and email — never published as if real. The
 * imprint does not show a VAT identification number.
 *
 * Operational checklist: apps/marketing-web/LEGAL.md
 */

import { appendAudienceMeasurement } from "./audience-measurement-shared";
import {
  marketingPrivacyCopyFr,
  marketingTermsCopyFr,
} from "./legal-content-fr-shared";
import {
  imprintBodiesForLocale,
  marketingPrivacyFromLocale,
  marketingTermsFromLocale,
  privacyCtaFromLocale,
} from "./legal-locale-bodies";
import {
  joinPartnersWith,
  marketingLegalControllerBlock,
  marketingLegalProviderLine,
} from "./legal-locale-fill";
import type {
  MarketingLegalBodyLocale,
  MarketingLocale,
} from "./locale-shared";
import { resolveMarketingLegalBodyLocale } from "./locale-shared";
import type { ImprintChromeStrings } from "./locales/helpers";
import {
  getMarketingCookieConsentCopy,
  getMarketingImprintChrome,
} from "./marketing-copy";
import { referralPrivacyFor } from "./referral-privacy-shared";

// —— Operator identity ————————————————————————————————————————————————

export type MarketingLegalOperator = {
  serviceName: string;
  /** Legal name of the provider (e.g. "Westara GbR"). Partners stay on `partners`. */
  operatorName: string;
  /** Legal form label (e.g. "GbR"). */
  legalForm: string;
  /** Personally liable partners (GbR Gesellschafter). */
  partners: string[];
  addressLines: string[];
  email: string;
  phone?: string | null;
  vatId?: string | null;
  /** Applicable law / venue line. */
  jurisdiction: string;
  /** Policy “last updated” date (ISO YYYY-MM-DD). */
  policyVersion: string;
};

/**
 * Stable policy revision for imprint / privacy / terms footnotes.
 * Bump when legal text materially changes.
 */
export const MARKETING_LEGAL_POLICY_VERSION = "2026-10-23";

/** Licensed AISP for SaaS live bank read. Name in privacy, Help, and consent. */
export const WESTARA_AIS_AISP_LEGAL_NAME = "finAPI GmbH";
export const WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME = "BANKSapi Technology GmbH";
/** Privacy/Help: AISPs that may perform the read when that path is enabled. */
export const WESTARA_AIS_AISP_LEGAL_NAMES = `${WESTARA_AIS_AISP_LEGAL_NAME} or ${WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME}`;
export const WESTARA_AIS_AISP_LEGAL_NAMES_DE = `${WESTARA_AIS_AISP_LEGAL_NAME} oder ${WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME}`;
export const WESTARA_AIS_AISP_LEGAL_NAMES_RU = `${WESTARA_AIS_AISP_LEGAL_NAME} или ${WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME}`;
export const WESTARA_AIS_AISP_LEGAL_NAMES_FR = `${WESTARA_AIS_AISP_LEGAL_NAME} ou ${WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME}`;
export const WESTARA_AIS_AISP_SUPERVISOR = "BaFin";

const AISP_CONSENT_ORDER = ["finapi", "banksapi"] as const;

const AISP_NAME_JOIN: Record<string, string> = {
  en: "or",
  de: "oder",
  es: "o",
  fr: "ou",
  it: "o",
  pt: "ou",
  nl: "of",
  da: "eller",
  pl: "lub",
  el: "ή",
  ru: "или",
};

/** Consent / Help: name the AISP(s) that may perform this read. Empty → both. */
export function aispLegalNamesForProviders(
  providers: readonly string[],
  locale?: string | null,
): string {
  const wanted = new Set(
    providers.map((id) => id.trim().toLowerCase()).filter(Boolean),
  );
  const ids = AISP_CONSENT_ORDER.filter((id) => wanted.has(id));
  const use = ids.length > 0 ? ids : [...AISP_CONSENT_ORDER];
  const names = use.map((id) =>
    id === "finapi"
      ? WESTARA_AIS_AISP_LEGAL_NAME
      : WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME,
  );
  if (names.length === 1) return names[0] ?? WESTARA_AIS_AISP_LEGAL_NAMES;
  const lang = (locale ?? "en").trim().toLowerCase().split("-")[0] ?? "en";
  const join = AISP_NAME_JOIN[lang] ?? "or";
  return names.join(` ${join} `);
}
/** Native depot API — not AIS. Name in privacy and Help when the connect is offered. */
export const WESTARA_ETORO_SERVICE_NAME = "eToro";
/** Shipped, env-gated broker-rail — not AIS. Same honesty shape as eToro. */
export const WESTARA_WEALTHAPI_SERVICE_NAME = "WealthAPI";
/** Env-gated Flex Web Service — not AIS, not MCP. */
export const WESTARA_IBKR_SERVICE_NAME = "Interactive Brokers";

/**
 * Legacy placeholder token — treated as unset (never shown on public surfaces).
 */
export const MARKETING_LEGAL_PHONE_PLACEHOLDER = "[TELEFON_NUMMER]";

/**
 * Documented example telephone (not a real line). Treated as unset on public
 * surfaces. Set a real number on `/ops/legal` → Identity when available.
 */
export const EXAMPLE_MARKETING_LEGAL_PHONE = "+49 69 9000 9000";

/**
 * Documented example USt-IdNr. (not a real tax ID). Treated as unset on public
 * surfaces. Set the real DE… id on `/ops/legal` → Identity when issued.
 */
export const EXAMPLE_MARKETING_LEGAL_VAT_ID = "DE999999999";

function normalizeLegalContactKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "");
}

const UNSET_LEGAL_PHONE_KEYS = new Set(
  [MARKETING_LEGAL_PHONE_PLACEHOLDER, EXAMPLE_MARKETING_LEGAL_PHONE].map(
    normalizeLegalContactKey,
  ),
);

const UNSET_LEGAL_VAT_KEYS = new Set([
  EXAMPLE_MARKETING_LEGAL_VAT_ID.trim().toLowerCase(),
]);

/**
 * Phone shown on public pages / email. Empty, `[TELEFON_NUMMER]`, and the
 * documented example number are omitted.
 */
export function publicLegalPhone(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim() || "";
  if (!trimmed) return null;
  const key = normalizeLegalContactKey(trimmed);
  if (UNSET_LEGAL_PHONE_KEYS.has(key) || key.includes("[telefon_nummer]")) {
    return null;
  }
  return trimmed;
}

/**
 * VAT / USt-IdNr. shown on public pages. Empty and the documented example
 * `DE999999999` are omitted.
 */
export function publicLegalVatId(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim() || "";
  if (!trimmed) return null;
  if (UNSET_LEGAL_VAT_KEYS.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

export const DEFAULT_MARKETING_LEGAL_OPERATOR: MarketingLegalOperator = {
  serviceName: "Westara",
  operatorName: "Westara GbR",
  legalForm: "GbR",
  partners: ["Marco Graf", "Olga Graf"],
  addressLines: ["Mittelweg 26", "60318 Frankfurt am Main", "Deutschland"],
  email: "legal@westara.io",
  phone: null,
  vatId: null,
  jurisdiction: "Recht der Bundesrepublik Deutschland",
  policyVersion: MARKETING_LEGAL_POLICY_VERSION,
};

export function resolveMarketingLegalOperator(input: {
  operatorName?: string | null;
  address?: string | null;
  email?: string | null;
  vatId?: string | null;
  serviceName?: string | null;
  jurisdiction?: string | null;
  legalForm?: string | null;
  partners?: string | null;
  phone?: string | null;
  policyVersion?: string | null;
}): MarketingLegalOperator {
  const addressLines = (input.address?.trim() || "")
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean);

  const partners = (input.partners?.trim() || "")
    .split(/;|,|\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return {
    serviceName:
      input.serviceName?.trim() || DEFAULT_MARKETING_LEGAL_OPERATOR.serviceName,
    operatorName:
      input.operatorName?.trim() ||
      DEFAULT_MARKETING_LEGAL_OPERATOR.operatorName,
    legalForm:
      input.legalForm?.trim() || DEFAULT_MARKETING_LEGAL_OPERATOR.legalForm,
    partners:
      partners.length > 0
        ? partners
        : DEFAULT_MARKETING_LEGAL_OPERATOR.partners,
    addressLines:
      addressLines.length > 0
        ? addressLines
        : DEFAULT_MARKETING_LEGAL_OPERATOR.addressLines,
    email: input.email?.trim() || DEFAULT_MARKETING_LEGAL_OPERATOR.email,
    phone: publicLegalPhone(input.phone),
    vatId: publicLegalVatId(input.vatId),
    jurisdiction:
      input.jurisdiction?.trim() ||
      DEFAULT_MARKETING_LEGAL_OPERATOR.jurisdiction,
    policyVersion: laterPolicyVersion(
      input.policyVersion,
      DEFAULT_MARKETING_LEGAL_OPERATOR.policyVersion,
    ),
  };
}

/**
 * True for a real calendar date in ISO YYYY-MM-DD form. Round-trips through
 * Date so "2026-13-45" and "2026-02-30" are rejected.
 */
export function isPolicyVersionDate(version: string): boolean {
  const value = version.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = Date.parse(`${value}T00:00:00.000Z`);
  if (Number.isNaN(t)) return false;
  return new Date(t).toISOString().slice(0, 10) === value;
}

/**
 * Effective policy date. An Ops-stored version only wins when it is a valid
 * date strictly newer than the code constant, so an older or invalid stored
 * row cannot hide a release. Compared as ISO YYYY-MM-DD strings.
 */
export function laterPolicyVersion(
  stored: string | null | undefined,
  constant: string,
): string {
  const value = stored?.trim() || "";
  if (isPolicyVersionDate(value) && value > constant) return value;
  return constant;
}

/** Format operator postal address as a single multi-line string. */
export function formatMarketingLegalAddress(
  op: MarketingLegalOperator,
): string {
  return op.addressLines.join("\n");
}

/**
 * City line for marketing/product footer company plate.
 * Prefers postal/city over street; strips a leading DE-style PLZ.
 */
export function marketingFooterCityLine(
  operator: Pick<MarketingLegalOperator, "addressLines">,
): string | null {
  const lines = operator.addressLines.map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  const cityRaw = lines.length >= 2 ? lines[1] : lines[0];
  if (!cityRaw) return null;
  const withoutPlz = cityRaw.replace(/^\d{4,5}\s+/, "").trim();
  return withoutPlz || cityRaw;
}

/**
 * Brand-facing operator plate for site footers: `Westara GbR · City`.
 * Uses service + legal form (not personal partner names — those stay on Impressum).
 */
export function marketingFooterOperatorPlate(
  operator: Pick<
    MarketingLegalOperator,
    "serviceName" | "legalForm" | "addressLines"
  >,
): string {
  const city = marketingFooterCityLine(operator);
  const brand = operator.serviceName.trim();
  const form = operator.legalForm.trim();
  const name = [brand, form].filter(Boolean).join(" ");
  if (!name) return city ?? "";
  return city ? `${name} · ${city}` : name;
}

/**
 * Fill `{year}` in a footer copyright template (e.g. `© {year} Westara`).
 * Replaces every occurrence (defensive if a locale repeats the token).
 */
export function marketingFooterCopyright(
  template: string,
  year: number = new Date().getFullYear(),
): string {
  return template.split("{year}").join(String(year));
}

// —— Shared section shape ——————————————————————————————————————————————

export type MarketingLegalSection = {
  heading: string;
  body: string;
  bullets?: string[];
};

export type MarketingLegalDoc = {
  title: string;
  lead: string;
  lastUpdatedLabel: string;
  sections: MarketingLegalSection[];
  footnote: string;
};

/** French typography: narrow no-break space before `:`. */
export const FRENCH_NARROW_NO_BREAK_SPACE = "\u202F";

/** Label plus policy date. French puts a narrow no-break space before the colon. */
export function formatLegalUpdatedStamp(
  lastUpdatedLabel: string,
  policyVersion: string,
  locale: string,
): string {
  const beforeColon = locale === "fr" ? FRENCH_NARROW_NO_BREAK_SPACE : "";
  return `${lastUpdatedLabel}${beforeColon}: ${policyVersion}`;
}

/** Imprint chrome + resolved display fields + legal notice sections. */
export type MarketingImprintDoc = ImprintChromeStrings & {
  /** "Westara GbR, Inhaber Marco Graf und Olga Graf, Mittelweg 26, 60318 Frankfurt am Main". */
  providerLine: string;
  phoneDisplay: string;
  phoneIsPlaceholder: boolean;
  sections: MarketingLegalSection[];
};

// —— Cookie consent (TDDDG) ————————————————————————————————————————————

/** localStorage key for marketing cookie preference. */
export const MARKETING_COOKIE_CONSENT_KEY = "captain.marketing.cookie-consent";

export type MarketingCookieConsentValue = "essential" | "all";

export function parseMarketingCookieConsent(
  raw: string | null | undefined,
): MarketingCookieConsentValue | null {
  if (raw === "essential" || raw === "all") return raw;
  return null;
}

export function marketingCookieConsentCopy(locale: MarketingLocale) {
  return getMarketingCookieConsentCopy(locale);
}

// —— Imprint / Impressum (DDG § 5) ——————————————————————————————————————

function imprintLegalSections(
  bodyLocale: MarketingLegalBodyLocale,
  op: MarketingLegalOperator,
  chrome: ImprintChromeStrings,
): MarketingLegalSection[] {
  const addressJoined = op.addressLines.join(", ");
  const partnersList = op.partners.join(", ");
  const translated = imprintBodiesForLocale(bodyLocale, op);
  if (translated) {
    const headings = [
      chrome.labels.jointLiability,
      chrome.labels.contentResponsibility,
      chrome.labels.disputeResolution,
      chrome.labels.jurisdiction,
    ];
    return translated.map((section, index) => ({
      heading: headings[index] ?? section.heading,
      body: section.body,
    }));
  }

  if (bodyLocale === "fr") {
    return [
      {
        heading: chrome.labels.jointLiability,
        body: `La ${op.legalForm} est une société de droit civil allemand (Gesellschaft bürgerlichen Rechts). Les associés (${partnersList}) sont tenus conjointement et solidairement (gesamtschuldnerisch) des obligations de la société sur leur patrimoine personnel, dans la mesure prévue par la loi.`,
      },
      {
        heading: chrome.labels.contentResponsibility,
        body: `Responsables des contenus journalistiques / rédactionnels au sens du § 18 Abs. 2 MStV (traité interétatique allemand sur les médias) :\n\n${partnersList}\n${op.addressLines.join("\n")}`,
      },
      {
        heading: chrome.labels.disputeResolution,
        body: `La Commission européenne a fermé la plateforme de règlement en ligne des litiges (ODR / OS-Plattform) le 20 juillet 2025. Un lien vers cette plateforme, ou une participation via celle-ci, n’est donc plus possible.\n\nNous ne sommes ni tenus ni disposés à participer à une procédure de règlement des litiges devant un organisme de médiation de la consommation.`,
      },
      {
        heading: chrome.labels.jurisdiction,
        body: `${op.jurisdiction}. Le for et les autres règles contractuelles figurent dans les conditions d’utilisation (AGB), le cas échéant. Adresse du prestataire : ${addressJoined}.`,
      },
    ];
  }

  if (bodyLocale === "ru") {
    return [
      {
        heading: chrome.labels.jointLiability,
        body: `${op.legalForm} — товарищество гражданского права по законодательству Германии (Gesellschaft bürgerlichen Rechts). Партнёры (${partnersList}) несут солидарную ответственность (gesamtschuldnerisch) по обязательствам товарищества своим личным имуществом в пределах, предусмотренных законом.`,
      },
      {
        heading: chrome.labels.contentResponsibility,
        body: `Ответственные за журналистское / редакционное содержание в смысле § 18 Abs. 2 MStV (межземельный договор о СМИ):\n\n${partnersList}\n${op.addressLines.join("\n")}`,
      },
      {
        heading: chrome.labels.disputeResolution,
        body: `Европейская комиссия закрыла платформу онлайн-урегулирования споров (ODR / OS-Plattform) 20 июля 2025 года. Ссылка на неё и участие через неё больше недоступны.\n\nМы не обязаны и не готовы участвовать в процедурах урегулирования споров перед органом потребительского арбитража.`,
      },
      {
        heading: chrome.labels.jurisdiction,
        body: `${op.jurisdiction}. Подсудность и прочие договорные правила — в условиях использования (AGB), если они применимы. Адрес поставщика: ${addressJoined}.`,
      },
    ];
  }

  if (bodyLocale === "de") {
    return [
      {
        heading: chrome.labels.jointLiability,
        body: `Die ${op.legalForm} ist eine Gesellschaft bürgerlichen Rechts. Die Gesellschafter (${partnersList}) haften für Verbindlichkeiten der Gesellschaft gesamtschuldnerisch mit ihrem Privatvermögen, soweit gesetzlich vorgesehen.`,
      },
      {
        heading: chrome.labels.contentResponsibility,
        body: `Verantwortlich für journalistische und redaktionelle Inhalte im Sinne von § 18 Abs. 2 MStV:\n\n${partnersList}\n${op.addressLines.join("\n")}`,
      },
      {
        heading: chrome.labels.disputeResolution,
        body: `Die Europäische Kommission hat die Online-Streitbeilegungsplattform (OS-Plattform / ODR) zum 20. Juli 2025 eingestellt. Eine Verlinkung oder Teilnahme an dieser Plattform ist daher nicht mehr möglich.\n\nWir sind nicht verpflichtet und nicht bereit, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.`,
      },
      {
        heading: chrome.labels.jurisdiction,
        body: `${op.jurisdiction}. Gerichtsstand und weitere vertragsrechtliche Angaben ergeben sich aus den Nutzungsbedingungen (AGB), soweit anwendbar.`,
      },
    ];
  }

  return [
    {
      heading: chrome.labels.jointLiability,
      body: `The ${op.legalForm} is a civil-law partnership under German law (Gesellschaft bürgerlichen Rechts). The partners (${partnersList}) are jointly and severally liable (gesamtschuldnerisch) for the partnership’s obligations with their personal assets, to the extent provided by law.`,
    },
    {
      heading: chrome.labels.contentResponsibility,
      body: `Responsible for journalistic / editorial content within the meaning of § 18(2) MStV (German Interstate Media Treaty):\n\n${partnersList}\n${op.addressLines.join("\n")}`,
    },
    {
      heading: chrome.labels.disputeResolution,
      body: `The European Commission shut down the Online Dispute Resolution (ODR) platform on 20 July 2025. Linking to or participating via that platform is therefore no longer available.\n\nWe are neither obliged nor willing to participate in dispute resolution proceedings before a consumer arbitration board.`,
    },
    {
      heading: chrome.labels.jurisdiction,
      body: `${op.jurisdiction}. Venue and further contractual rules appear in the Terms of use (AGB) where applicable. Address of the provider: ${addressJoined}.`,
    },
  ];
}

export function marketingImprintCopy(
  locale: MarketingLocale,
  op: MarketingLegalOperator = DEFAULT_MARKETING_LEGAL_OPERATOR,
): MarketingImprintDoc {
  const chrome = getMarketingImprintChrome(locale);
  const bodyLocale = resolveMarketingLegalBodyLocale(locale);
  const phonePublic = publicLegalPhone(op.phone);

  return {
    ...chrome,
    providerLine: marketingLegalProviderLine(op),
    phoneDisplay: phonePublic ?? "",
    phoneIsPlaceholder: !phonePublic,
    sections: imprintLegalSections(bodyLocale, op, chrome),
  };
}

const MARKETING_PRIVACY_CTA = {
  en: "Start a free Solo trial — no credit card",
  de: "Solo kostenlos testen — ohne Kreditkarte",
} as const;

/** Privacy-page trial button. Locales without their own line use the English one. */
export function getMarketingPrivacyCta(locale: MarketingLocale): string {
  return (
    privacyCtaFromLocale(locale) ??
    (locale === "de" ? MARKETING_PRIVACY_CTA.de : MARKETING_PRIVACY_CTA.en)
  );
}

// —— Privacy / Datenschutz (DSGVO) ——————————————————————————————————————

function marketingPrivacyCopyDraft(
  locale: MarketingLocale,
  op: MarketingLegalOperator = DEFAULT_MARKETING_LEGAL_OPERATOR,
): MarketingLegalDoc {
  const bodyLocale = resolveMarketingLegalBodyLocale(locale);

  const phonePublic = publicLegalPhone(op.phone);
  const translatedPrivacy = marketingPrivacyFromLocale(
    bodyLocale,
    op,
    phonePublic,
  );
  if (translatedPrivacy) return translatedPrivacy;

  const controllerBlockDe = marketingLegalControllerBlock(
    op,
    "E-Mail: ",
    phonePublic ? `Telefon: ${phonePublic}` : null,
  );
  const controllerBlockEn = [
    `${op.operatorName}, partners ${joinPartnersWith(op.partners, "and")}`,
    ...op.addressLines,
    `Email: ${op.email}`,
    phonePublic ? `Phone: ${phonePublic}` : null,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");
  const controllerBlockRu = [
    `${op.operatorName}, партнёры ${joinPartnersWith(op.partners, "и")}`,
    ...op.addressLines,
    `Почта: ${op.email}`,
    phonePublic ? `Телефон: ${phonePublic}` : null,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");

  if (bodyLocale === "ru") {
    return {
      title: "Политика конфиденциальности",
      lead: "Westara устроена так, чтобы финансовые данные дома оставались конфиденциальными: другие домохозяйства не видят ваши данные, и мы никогда их не продаём. Это уведомление объясняет обработку персональных данных на публичном сайте (www) и в SaaS-продукте (приложение) по статьям 13 и 14 GDPR (DSGVO).",
      lastUpdatedLabel: "Обновлено",
      sections: [
        {
          heading: "1. Ответственный за обработку",
          body: `Ответственный за обработку персональных данных в SaaS-предложении и на маркетинговом сайте:\n\n${controllerBlockRu}\n\nУправляющие партнёры: ${op.partners.join(", ")}.\nПравовая форма: ${op.legalForm} (партнёры несут солидарную ответственность по германскому праву).`,
        },
        {
          heading: "2. Сфера действия",
          body: "Эта политика распространяется на публичный маркетинговый сайт (например westara.io / www.westara.io) и SaaS-продукт (например app.westara.io), где мы выступаем ответственными за обработку.\n\nУстановки Self-hosted / Sovereign хранят данные на сервере оператора экземпляра. Там оператор дополнительно или в первую очередь является ответственным; эта политика применяется к таким установкам только там, где данные обрабатываем мы сами (например необязательная телеметрия, которую вы явно включаете — по умолчанию выключена).",
        },
        {
          heading: "3. Какие данные мы обрабатываем",
          body: "В зависимости от использования могут относиться следующие категории:",
          bullets: [
            "Данные аккаунта: почта, отображаемое имя, хешированные пароли, метаданные сессии и входа, необязательные поля профиля и онбординга",
            "Данные сеансов и безопасности: Для каждого входа мы сохраняем идентификатор сеанса, время входа и последней активности, название устройства (например, «Firefox · macOS») и примерное местоположение (город и страну), которое наш хостинг-провайдер определяет по вашему IP-адресу. Сам IP-адрес для этого мы не сохраняем. В разделе «Аккаунт и безопасность» вы видите активные сеансы и можете завершить отдельные сеансы или все сеансы на других устройствах. При входе с нового устройства или из новой страны мы отправляем вам письмо безопасности.",
            "Содержание в приложении (особо чувствительное): домашний бюджет, фактические расходы и доходы, данные портфеля и сделок, денежные позиции, балансы Bitcoin (только watch-only / zpub — без приватных ключей), которые вы вносите или импортируете",
            "Секреты интеграций: ключи API необязательных сервисов (например рыночные данные, xAI, ключи чтения eToro) — хранятся в зашифрованном виде",
            "Платёжные и расчётные данные: через Stripe (полные номера карт мы не храним); метаданные счетов для торговых и налоговых целей",
            "Переписка: сообщения в поддержку и отзывы, которые вы нам отправляете; при явном согласии — фиксация и доставка необязательных писем (обучение, продукт, новости); отзывы, которые вы отправляете в приложении, со страницей, с которой они отправлены, и вашим желанием получить ответ",
            "Технические данные: IP-адрес, метки времени, user-agent, журналы доступа и ошибок в объёме, нужном для работы и безопасности",
            "Предпочтения сайта: язык и оформление (необходимые cookie / local storage)",
            "Необязательная аналитика сайта: измерение использования и производительности только с согласия (см. Cookie)",
            "Источник регистрации: если вы создаёте аккаунт по ссылке с нашего сайта, мы сохраняем вместе с вашим аккаунтом, по какой ссылке и из какой кампании вы пришли (выбранный тариф, место ссылки, параметры кампании). Цель: оценивать эффективность нашего сайта и кампаний. Правовое основание: ст. 6(1)(f) GDPR; вы можете возразить (ст. 21 GDPR). Срок хранения: 12 месяцев с момента регистрации.",
            "Контекст ИИ: для Ask Westara и разборов ИИ — контекст, подготовленный для запроса; для автоматических ИИ-подсказок в Обзоре — только тип заметки, стандартная категория, месяц и рассчитанные значения (см. раздел 10); для других автоматических функций ИИ — данные, нужные для задачи (например, тексты операций, категории); никогда не полный экспорт картины дома или портфеля. Westara никогда не добавляет ключи или выгрузку хранилища в содержимое запроса к ИИ. То, что вы сами вводите или вставляете, уходит провайдеру ИИ в том виде, в каком вы это написали. Распознанные IBAN мы предварительно удаляем; это удаётся не во всех случаях",
            `Банковский импорт / Open Banking (AIS): только если вы сами подключаете импорт; AISP видит сырые проводки для чтения; Westara затем хранит список счетов, IBAN и владельца, если банк их отдаёт, остатки и проводки через ${WESTARA_AIS_AISP_LEGAL_NAMES_RU}`,
            `API брокера (${WESTARA_ETORO_SERVICE_NAME}): только если вы вставляете ключи чтения на депо — ключи зашифрованы, сделки и снимки кассы/крипто в рабочем пространстве; ключи записи отклоняются. Это не PSD2 AIS`,
            `Брокерский канал (${WESTARA_WEALTHAPI_SERVICE_NAME}): поставляется, включается средой, не PSD2 AIS — та же честность, что у ${WESTARA_ETORO_SERVICE_NAME}; refresh зашифрован; запись и ордера отклоняются`,
            `API брокера (${WESTARA_IBKR_SERVICE_NAME}): только если вы вставляете токен Flex Web Service и ID запроса на депо — токен зашифрован, сделки и снимки кассы в рабочем пространстве; это не PSD2 AIS и не MCP. Ордера отклоняются`,
          ],
        },
        {
          heading: "4. Повышенная осторожность к домашним и финансовым данным",
          body: "Домашний бюджет, проводки, портфели и связанное содержание экономически и личностно особо чувствительны. Мы относимся к ним с повышенной осторожностью:",
          bullets: [
            "Данные вашего аккаунта и финансовые данные шифруются при передаче (TLS) и хранятся в зашифрованном виде у наших провайдеров хостинга и баз данных. Анонимную статистику посещений (Umami) мы ведём на собственном сервере; она не содержит данных аккаунта или финансовых данных.",
            "Разделение арендаторов (tenant isolation) и row-level security, где это реализовано",
            "Эти содержательные данные не используются для рекламы, профилирования в пользу третьих лиц или продажи",
            "Доступ персонала только по законному поводу поддержки и только в необходимом объёме",
            "Bitcoin: только без хранения активов (watch-only / zpub); приватные ключи и seed-фразы мы не запрашиваем и не храним",
          ],
        },
        {
          heading: "5. Цели и правовые основания",
          body: "Мы обрабатываем данные только при наличии правового основания:",
          bullets: [
            "Ст. 6(1)(b) GDPR — исполнение договора и преддоговорные шаги (аккаунт, функции приложения, подписка, поддержка, экспорт данных); запросы через ваш собственный ключ xAI (см. раздел 10); обработка ваших отзывов и, по вашему желанию, ответ на них ((b) и (f)).",
            "Отображение и управление активными сеансами, а также письма безопасности при новых входах (ст. 6(1)(b) GDPR; дополнительно (f) — защита аккаунта от несанкционированного доступа)",
            "Ст. 6(1)(c) GDPR — правовые обязанности (например хранение счетов по торговому и налоговому праву)",
            "Ст. 6(1)(f) GDPR — законные интересы в безопасной работе, предотвращении злоупотреблений, разборе ошибок и улучшении продукта в агрегированном / анонимизированном виде (с учётом ваших прав; минимальное журналирование); автоматические функции ИИ, например формулировка заметок «Новое для вас» в Обзоре (возражение по ст. 21 GDPR — каждым участником в приложении в разделе Интеграции → Grok) и сортировка новых банковских операций или ежедневная сводка по списку наблюдения (возражение по ст. 21 GDPR для домохозяйства — на legal@westara.io)",
            "Ст. 6(1)(a) GDPR — согласие, в частности на необязательные аналитические cookie, необязательные письма (обучение, продукт, новости) после double opt-in и добровольные интеграции, если это ещё не требуется договором; отзыв в любой момент с действием на будущее",
          ],
        },
        {
          heading: "6. Хостинг, получатели и обработчики",
          body: "Logo.dev. Мы получаем логотипы компаний по вашим позициям от Logo.dev (Logodev, Inc., США) через наш собственный сервер и временно сохраняем их. Никакие ваши персональные данные, включая IP-адрес, не передаются в Logo.dev.\n\nМы привлекаем тщательно выбранных поставщиков. Если они обрабатывают персональные данные по нашему поручению, мы опираемся на договоры обработки по ст. 28 GDPR или стандартные Data Processing Agreements (DPA) поставщиков и ведём внутренний перечень используемых обработчиков. Типичные получатели:",
          bullets: [
            "Vercel Inc. — хостинг и доставка сайта/приложения (edge/CDN); необязательные Web Analytics и Speed Insights только с согласия",
            "Neon, Inc. — база PostgreSQL для SaaS-продукта; производственные данные размещаются в ЕС (обычно AWS eu-central-1 / Франкфурт или другой настроенный регион ЕС)",
            "Stripe, Inc. / Stripe Payments Europe Limited — карточные платежи и подписки (частично самостоятельная ответственность за платёжные данные)",
            "Resend (отправка электронной почты) — Для отправки писем мы используем Resend, Plus Five Five, Inc., 2261 Market Street #5039, San Francisco, CA 94114, США. Через него мы отправляем транзакционные письма (например, вход, подтверждения, уведомления об аккаунте; ст. 6(1)(b) GDPR) и — только с вашего согласия — нашу рассылку, то есть необязательные письма из раздела 21 (ст. 6(1)(a) GDPR). Обрабатываются адрес электронной почты, при необходимости имя и технические данные отправки. С Resend заключён договор об обработке данных (ст. 28 GDPR); передача данных в США осуществляется на основании решения Европейской комиссии об адекватности в отношении EU-U.S. Data Privacy Framework (ст. 45 GDPR), по которому Resend сертифицирован, а также дополнительно на основании стандартных договорных условий ЕС (ст. 46(2)(c) GDPR; имплементационное решение (ЕС) 2021/914). Обработка осуществляется преимущественно в США; после окончания договора Resend удаляет данные в течение 90 дней.",
            "xAI — функции ИИ: когда вы пользуетесь Ask Westara или разборами ИИ, а также автоматически для некоторых функций ИИ (например, формулировка заметок «Новое для вас» в Обзоре, сортировка новых банковских операций, ежедневная сводка по списку наблюдения); каждый раз только данные, нужные для задачи. Против автоматических ИИ-подсказок в Обзоре каждый участник может возразить за себя в приложении в разделе Интеграции → Grok; против остальных автоматических функций — по адресу legal@westara.io, тогда мы отключим их для всего домохозяйства.",
            "xAI (собственный ключ) — только если вы сами сохраняете ключ API xAI: запросы, содержащие только данные, которые вы сами ведёте в Westara, мы передаём в xAI по вашему поручению. При этом xAI не действует как наш обработчик; применяются ваш собственный договор с xAI и его условия, в том числе о хранении.",
            "Sentry (Functional Software, Inc.) — мониторинг ошибок приложения; события очищаются; без session replay",
            "Google LLC — необязательный вход Google только в облаке (SaaS); поставщик видит, что вы пользуетесь Westara",
            "Apple Inc. — необязательный Sign in with Apple только в облаке (SaaS); Hide My Email может передать relay-адрес вместо вашего ящика",
            `${WESTARA_AIS_AISP_LEGAL_NAMES_RU} (AISPs под надзором ${WESTARA_AIS_AISP_SUPERVISOR}, ЕЭЗ) — необязательное чтение банка по PSD2 только если вы его подключаете и тариф это открывает; AISP видит сырые проводки; файловый импорт (CSV/CAMT) AISP не использует`,
            `${WESTARA_ETORO_SERVICE_NAME} — необязательное подключение депо (только ключи чтения), если вы его настроите; ${WESTARA_ETORO_SERVICE_NAME} остаётся ответственным за брокерский счёт; мы храним возвращённые данные портфеля`,
            `${WESTARA_WEALTHAPI_SERVICE_NAME} — поставляемый, включаемый средой брокерский канал (не PSD2 AIS), если вы его подключаете; refresh хранится зашифрованным; запись и ордера отклоняются; мы храним возвращённые данные портфеля`,
            "PostHog (продуктовая аналитика) — Чтобы улучшать Westara, мы анализируем использование приложения, например, какие функции используются. Для этого мы используем PostHog, PostHog, Inc., 2261 Market St., #4008, San Francisco, CA 94114, США, с хранением данных в ЕС (Франкфурт). Мы передаём только псевдонимные события использования с псевдонимизированным (хешированным) идентификатором — без адреса электронной почты, имени, IP-адреса и содержания операций. Правовое основание — наш законный интерес в работающем и удобном приложении (ст. 6(1)(f) GDPR). С PostHog заключён договор об обработке данных (ст. 28 GDPR); на случай возможного доступа из США применяются стандартные договорные условия ЕС (ст. 46 GDPR). Данные удаляются через 12 месяцев, при удалении вашего аккаунта — раньше. Вы можете в любое время возразить против этого анализа (ст. 21 GDPR), написав на legal@westara.io.",
          ],
        },
        {
          heading: "7. Международные передачи (в особенности США / xAI)",
          body: "Некоторые поставщики учреждены или используют субобработчиков в США или других третьих странах вне ЕЭЗ. Если решение об адекватности не применяется, мы опираемся на надлежащие гарантии по ст. 46 GDPR — в частности стандартные договорные условия ЕС (SCC) — и дополнительные технические и организационные меры (шифрование, ограничение доступа, минимизация данных).\n\nНаш поставщик ИИ (xAI) обрабатывает данные в США. Данные передаются туда, когда вы пользуетесь Ask Westara или разборами ИИ, а также автоматически для некоторых функций ИИ — например, при формулировке заметок «Новое для вас» в Обзоре, при сортировке новых банковских операций или для ежедневной сводки по списку наблюдения. Для каждой задачи мы передаём только нужные ей данные — никогда полный экспорт картины дома, бюджета или портфеля. Тексты операций и имена получателей могут входить. Против автоматических ИИ-подсказок в Обзоре каждый участник может возразить за себя в приложении в разделе Интеграции → Grok; против остальных автоматических функций ИИ вы можете в любой момент возразить, написав на legal@westara.io, тогда мы отключим их для вашего домохозяйства. При собственном ключе мы передаём запросы по вашему поручению в рамках вашего собственного договора с xAI. Сведения о субобработчиках — в DPA поставщиков.\n\nМониторинг ошибок (Sentry) может включать поставщика в США; события очищаются, session replay не используется.\n\nНеобязательный вход через Google или Apple в облаке (SaaS) — передача американскому поставщику идентификации, только если вы нажимаете эту кнопку. Self-hosted / Sovereign социальный вход не предлагает.\n\nНеобязательные API брокера (eToro, WealthAPI) при подключении вызывают публичный API поставщика. Брокер или канал самостоятельно отвечает за счёт и может использовать инфраструктуру вне ЕЭЗ по своим условиям.",
        },
        {
          heading: "8. Банковский импорт, Open Banking (AIS) и API брокеров",
          body: `Основной банковский импорт — файл, который загружаете вы (CSV/CAMT). Файловый импорт не использует AISP — это частный путь без лицензированного читателя. Необязательное живое чтение (PSD2 AIS) идёт через ${WESTARA_AIS_AISP_LEGAL_NAMES_RU}, лицензированных поставщиков услуги информации о счёте (AISP) в ЕЭЗ под надзором ${WESTARA_AIS_AISP_SUPERVISOR}, только по вашей инициативе и разрешению банка и только если тариф это открывает.\n\nWestara не является AISP. Мы не держим сертификаты PSD2, не проводим сильную аутентификацию клиента в вашем банке и не храним пароли онлайн-банка, PIN или TAN. AISP, который выполняет чтение (${WESTARA_AIS_AISP_LEGAL_NAMES_RU}), видит сырые проводки, нужные для этого чтения. После вашего разрешения в банке мы получаем и храним в рабочем пространстве арендатора: список счетов и реквизиты (включая IBAN и имя владельца, если банк их отдаёт), остатки и проводки (контрагент и назначение). Списки в продукте показывают последние четыре цифры; вы можете экспортировать или удалить данные. Платёжные счета попадают в Факт. Если банк на том же входе отдаёт и депо, позиции и сделки идут в журнал, не в Факт. Первый живой запрос охватывает примерно 90 дней; поздние запросы добавляют только новые дни.\n\nЖивой Open Banking в облаке или на установке Self-hosted / Sovereign — не путь «Westara ничего не видит»: AISP по-прежнему видит сырые проводки, а Westara по-прежнему хранит одобренный список, остатки и проводки. Self-hosted / Sovereign остаётся файловым, пока вы сами не подключите живой AIS.\n\nОтключение банка в приложении останавливает новые запросы и отзывает живой вход. Сохранённые строки Факта, журнала и счета Westara остаются, если вы не выберете необязательное удаление импортированных строк Open Banking на этих счетах, или пока вы не удалите их в приложении или не удалите аккаунт Westara. Файловый импорт остаётся.\n\nAISP, который выполняет чтение (${WESTARA_AIS_AISP_LEGAL_NAMES_RU}), самостоятельно отвечает за банковский интерфейс и согласие по своей лицензии AISP. Обработка данных, переданных в Westara, следует договорным и конфиденциальным условиям с поставщиком (включая ст. 28 GDPR, если поставщик действует как обработчик). Приглашённые вами члены дома могут видеть те же книги согласно совместному доступу.\n\nНеобязательное подключение брокера (${WESTARA_ETORO_SERVICE_NAME}) — не PSD2 AIS. Вы вставляете ключи чтения (Public / Private) ${WESTARA_ETORO_SERVICE_NAME} на депо. Ключи записи отклоняются и не хранятся. Мы шифруем ключи чтения и вызываем публичный API ${WESTARA_ETORO_SERVICE_NAME} по вашей инициативе. Возвращённые сделки, снимки кассы и крипто-кошельков хранятся в рабочем пространстве для журнала и позиций. ${WESTARA_ETORO_SERVICE_NAME} самостоятельно отвечает за брокерский счёт. Отключение всегда удаляет ключи и останавливает новые запросы. Импортированные строки ${WESTARA_ETORO_SERVICE_NAME} остаются, если вы не выберете необязательное удаление на этом депо. Ключи и сырая история ${WESTARA_ETORO_SERVICE_NAME} не отправляются в xAI. CSV-импорт остаётся и использует ту же идентичность строк.\n\nНеобязательный брокерский канал (${WESTARA_WEALTHAPI_SERVICE_NAME}) поставляется, включается средой и не является PSD2 AIS — та же честность, что у ${WESTARA_ETORO_SERVICE_NAME}. Refresh-токены хранятся зашифрованными. Запись и ордера отклоняются. Отключение всегда удаляет сохранённый refresh и останавливает новые запросы. Импортированные строки остаются, если вы не выберете необязательное удаление на этом депо. ${WESTARA_WEALTHAPI_SERVICE_NAME} самостоятельно отвечает за брокерское подключение.\n\n${WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME} — второй лицензированный AISP в ЕЭЗ за тем же адаптером; предлагается только когда операторы его включают.\n\nТипичный поток данных: приложение работает на Vercel; книги хранятся в Neon в ЕС (обычно Франкфурт). Вы либо загружаете файл (без AISP), либо подключаете AIS (${WESTARA_AIS_AISP_LEGAL_NAMES_RU} видит сырые проводки). Ask Westara и автоматические функции ИИ отправляют в xAI данные, нужные для конкретной задачи. Поставщики котировок дают отметки.`,
        },
        {
          heading: "Типичный поток данных",
          body: "Облачные книги хранятся в ЕС. Это резидентность плюс конверт домохозяйства для оставшихся IBAN, имён держателя, заметок счёта и получателя, когда конверт включён. Это не обещание, что книги никто не прочитает, и не иммунитет от иностранного законного доступа. Self-hosted / Sovereign — единственное обещание отсутствия доступа: мы не обслуживаем эту базу.",
          bullets: [
            "Приложение (Vercel) — сайт и captain-приложение",
            "Книги (Neon, ЕС, обычно Франкфурт) — рабочее пространство арендатора; оставшиеся IBAN / держатель / заметки / получатель запечатаны ключом домохозяйства, когда конверт включён",
            "Файловый импорт (CSV / CAMT) — частный путь; без AISP",
            `Необязательный живой AIS — ${WESTARA_AIS_AISP_LEGAL_NAMES_RU} видят сырые проводки`,
            "Ask Westara и автоматические функции ИИ — данные, нужные для задачи, в xAI; могут входить тексты операций и имена получателей",
            "Поставщики котировок — только отметки",
          ],
        },
        {
          heading: "9. Cookie и сходные технологии (TDDDG)",
          body: "На маркетинговом сайте мы сохраняем:",
          bullets: [
            "Необходимое: языковое предпочтение (captain-locale-preference) и режим оформления (captain-theme-preference / local storage) — нужно для выбранного вами отображения; § 25 абз. 2 TDDDG / ст. 6(1)(f) или (b) GDPR",
            "Необязательное (только с согласия): Vercel Web Analytics и Speed Insights — охват и производительность; § 25 абз. 1 TDDDG / ст. 6(1)(a) GDPR. Без согласия необязательные аналитические cookie не загружаются",
            "Выбор хранится локально (captain.marketing.cookie-consent) как essential или all; изменить его можно в любой момент через «Настройки cookie» в баннере или подвале",
          ],
        },
        {
          heading: "10. Функции ИИ",
          body: "Помощь в чате и разборы ИИ зависят от тарифа. Когда вы ими пользуетесь, партнёру по ИИ (xAI) уходит контекст, подготовленный для вопроса. Полный экспорт картины дома или портфеля мы никогда не передаём.\n\nАвтоматические ИИ-подсказки в Обзоре («Новое для вас»).\nWestara рассчитывает по вашим данным в выбранном сейчас представлении (Я, один человек или Все) до трёх коротких заметок — например, насколько категория расходов в прошлом месяце превысила ваш план, сколько ваши подписки стоят в год или какую долю ваших вложений составляет крупнейшая позиция в портфеле. Этот расчёт выполняет само наше приложение, без ИИ. Только чтобы готовые рассчитанные заметки были сформулированы предложением, мы не чаще одного раза в день для каждого представления передаём в xAI следующие сведения: тип заметки, название стандартной категории, месяц и рассчитанные суммы или проценты. Операции, имена получателей платежей, названия договоров и ценных бумаг, имена людей, созданные вами названия категорий и данные счетов мы для этого не передаём. Категории, по которым можно сделать выводы о здоровье, религии, политических взглядах, членстве в профсоюзе или сексуальной жизни, для этих заметок мы не используем. В представлении «Все» заметки относятся к данным всех участников, которых охватывает это представление.\n\nПравовое основание — наш законный интерес в том, чтобы понятно представить вам ваши собственные цифры (ст. 6(1)(f) GDPR). Вы можете в любой момент возразить (ст. 21 GDPR), причём каждый участник за себя, прямо в приложении переключателем «Автоматические ИИ-подсказки» в разделе Интеграции → Grok. Тогда мы продолжим показывать заметки, но только как готовые текстовые блоки, и ничего не будем передавать для них в xAI. Ваше возражение распространяется и на ваши данные в представлении «Все» у других участников вашего домохозяйства. Этот переключатель касается только заметок в Обзоре, а не других автоматических функций из следующего абзаца. Сформулированные предложения мы временно храним в вашем рабочем пространстве и заменяем при следующем обновлении; они удаляются вместе с вашим аккаунтом.\n\nДругие автоматические функции ИИ.\nСортировка новых банковских операций, предложения правил бюджета и сопоставления подключённых банковских счетов, распределение оставшихся позиций чеков и ежедневная сводка по списку наблюдения передают данные, нужные для конкретной задачи; в них могут входить тексты операций и имена получателей. Правовое основание — также ст. 6(1)(f) GDPR. Эти функции — одна настройка для всего домохозяйства: если вы возразите по адресу legal@westara.io, мы отключим их для вашего домохозяйства.\n\nСобственный ключ xAI.\nЕсли вы сохраняете собственный ключ API xAI, мы используем его только для запросов с данными, которые вы сами ведёте в Westara (не с данными других участников домохозяйства и не со счетами, которые вы отметили как общие или партнёрские). Все остальные запросы никогда не идут через ваш собственный ключ. К запросам через ваш ключ применяется ваш собственный договор с xAI (см. раздел 6); правовое основание — ст. 6(1)(b) GDPR.\n\nТексты, созданные ИИ, мы помечаем в приложении. Подробнее — в справке (Grok / конфиденциальность). Историю чата можно очистить в приложении, где это предусмотрено. Выводы ИИ — необязательная помощь, не финансовая, инвестиционная, налоговая, юридическая или страховая консультация.",
        },
        {
          heading: "11. Сроки хранения",
          body: "Персональные данные мы храним только столько, сколько нужно для целей:",
          bullets: [
            "Данные аккаунта и содержание приложения: пока существует аккаунт и функции этого требуют",
            "Данные сеансов: пока сеанс активен, затем 30 дней после выхода или последней активности",
            "Записи об отправке писем безопасности: не более 90 дней",
            "После удаления аккаунта: удаление или анонимизация в рабочие сроки (как правило в течение 30 дней), если нет законных обязанностей хранения",
            "Счета и платёжные документы: обычно 6–10 лет по торговому и налоговому праву",
            "Журналы безопасности и доступа: краткосрочно (обычно дни или несколько недель), если инцидент не требует более долгого хранения",
            "Проводки Open Banking (AIS): остаются в содержании приложения после отключения банка, если вы не выберете необязательное удаление импортированных строк Open Banking на этих счетах, или пока вы не удалите строки в приложении или аккаунт",
            "Ключи чтения eToro: удаляются при отключении. Импортированные строки eToro остаются, если вы не выберете необязательное удаление на этом депо",
            "WealthAPI refresh: удаляется при отключении. Импортированные строки WealthAPI остаются, если вы не выберете необязательное удаление на этом депо",
            "Токен IBKR Flex: удаляется при отключении. Импортированные строки IBKR остаются, если вы не выберете необязательное удаление на этом депо",
            "Согласие на cookie: до отзыва или очистки локального хранилища",
            "Согласие на необязательные письма: запись доказательства (время, редакция формулировки, источник, статус) пока существует аккаунт и затем в рабочие сроки, если нам нужно подтвердить правомерность",
            "Отзывы из приложения: до обработки, не более 12 месяцев",
            "Публичные страницы помощи: только статья и да или нет, плюс хеш IP-адреса вместо самого адреса. Новый ответ по той же статье заменяет прежний.",
            "Кэш ИИ-заметок: до следующего обновления, не позднее удаления аккаунта",
          ],
        },
        {
          heading: "12. Ваши права",
          body: "По GDPR у вас есть в частности право на:",
          bullets: [
            "доступ (ст. 15)",
            "исправление (ст. 16)",
            "удаление (ст. 17)",
            "ограничение обработки (ст. 18)",
            "переносимость данных (ст. 20) — структурированный, общеупотребимый, машиночитаемый формат",
            "возражение против обработки на основании законных интересов (ст. 21)",
            "отзыв данного согласия с действием на будущее (ст. 7(3))",
          ],
        },
        {
          heading: "13. Как осуществить права",
          body: `Экспорт и удаление по возможности предусмотрены в настройках аккаунта приложения. Кроме того вы можете написать нам на ${op.email}. Мы отвечаем в законные сроки (как правило в течение месяца). Для проверки личности можем запросить подходящие подтверждения.`,
        },
        {
          heading: "14. Жалоба в надзорный орган",
          body: "Вы вправе подать жалобу в орган по защите данных, в частности в государстве-члене вашего обычного проживания, места работы или предполагаемого нарушения. Для местонахождения ответственного в Гессене (Германия) в том числе компетентен:\n\nУполномоченный земли Гессен по защите данных и свободе информации (HBDI)\nGustav-Stresemann-Ring 1\n65189 Wiesbaden\nDeutschland\nhttps://datenschutz.hessen.de",
        },
        {
          heading: "15. Нет продажи в рекламу",
          body: "Мы не продаём ваши персональные данные третьим лицам для рекламы. Содержание дома и портфеля обрабатывается, чтобы оказывать вам услугу — не чтобы строить рекламные профили и не чтобы продавать брокерам данных.",
        },
        {
          heading: "16. Обязанность предоставить данные и последствия отказа",
          body: "Без отдельных данных (например почты и аутентификации) мы не можем предоставить аккаунт или договор. Необязательные данные (ИИ, банковский импорт, аналитические cookie) не требуются для базового бесплатного использования маркетингового сайта. Непредоставление необязательных данных ограничивает только соответствующие необязательные функции.",
        },
        {
          heading: "17. Автоматизированные решения",
          body: "Исключительно автоматизированных решений по ст. 22 GDPR с правовыми последствиями или сопоставимым существенным воздействием нет. Выводы ИИ — лишь помощь и не являются обязательной финансовой или юридической консультацией.",
        },
        {
          heading: "18. Нарушение защиты персональных данных",
          body: "При нарушении защиты персональных данных (data breach) мы уведомляем компетентный надзорный орган по ст. 33 GDPR и — если требуется — затронутых лиц по ст. 34 GDPR, если вероятен высокий риск для ваших прав и свобод.",
        },
        {
          heading: "19. Оценка воздействия на защиту данных (DPIA)",
          body: "Для обработки особо чувствительных домашних и финансовых данных в SaaS-контексте мы ведём оценку воздействия на защиту данных (ст. 35 GDPR) и обновляем её при существенных изменениях обработки, если риск для прав и свобод физических лиц предположительно высок. Результаты входят в технические и организационные меры. Краткое изложение может быть предоставлено по запросу на адрес из импрессума, если этому не препятствуют коммерческие тайны.",
        },
        {
          heading: "20. Self-hosted / Sovereign",
          body: "Self-hosted / Sovereign — альтернативное развёртывание того же приложения из исходного кода (сегодня — техническая настройка; готовый Docker-образ и пакет Start9 в разработке). Книги, которые Westara не размещает, остаются на вашем сервере — это обещание без доступа к этим книгам. Необязательные исходящие соединения (котировки, AIS, ИИ) — ваш выбор; живой AIS на домашнем сервере по-прежнему передаёт сырые проводки AISP. Оператор экземпляра обычно является основным ответственным за хранящиеся там содержательные данные. Наша ответственность ограничена предоставляемым ПО и — если вообще — необязательными сервисами, которые мы эксплуатируем и которые вы сознательно подключаете.",
        },
        {
          heading: "21. Необязательные письма",
          body: "Если вы явно согласитесь, мы иногда присылаем вам письма о семейном капитале, продукте и полезных материалах на адрес почты аккаунта. Эти письма — рассылка по настоящей политике. Отдельного согласия на неё нет. Аккаунт работает и без этого согласия; галочка заранее не проставлена. Мы отправляем такие письма только после того, как вы подтвердите, что адрес электронной почты принадлежит вам: если адрес ещё не подтверждён, это происходит по ссылке подтверждения в письме о подтверждении аккаунта, которое тогда содержит указание на вашу регистрацию; если адрес уже подтверждён по этой ссылке, достаточно галочки в аккаунте, в который вы вошли (double opt-in). Если адрес отмечен подтверждённым без этой ссылки, мы отправляем одно письмо со ссылкой подтверждения, и такие письма начинаются только после этого перехода. В доказательство согласия мы храним ваш идентификатор пользователя, время, место регистрации в приложении, версию и формулировку показанного текста согласия, а также способ подтверждения (ст. 7(1) GDPR), пока вы получаете эти письма и затем до окончания срока исковой давности по возможным требованиям (как правило, три года до конца года). Транзакционная почта (подтверждение, вход, счета, безопасность, приглашения) и уведомления Radar от этого не зависят. Вы можете отозвать согласие в любой момент в профиле или по ссылке отписки в таком письме с действием на будущее. Эти письма не содержат сумм дома и портфеля.",
        },
      ],
      footnote: `Формальные сведения о поставщике — в импрессуме. При расхождениях действуют импрессум, этот текст и применимое право. Обновлено: ${op.policyVersion}.`,
    };
  }

  if (bodyLocale === "fr") {
    return marketingPrivacyCopyFr(op, phonePublic);
  }

  if (bodyLocale === "de") {
    return {
      title: "Datenschutzerklärung",
      lead: "Westara ist so gebaut, dass Haushalts-Finanzdaten privat bleiben – andere Haushalte sehen Ihre Daten nicht, und wir verkaufen sie nie. Diese Erklärung informiert über die Verarbeitung personenbezogener Daten auf der Website (www) und im SaaS-Produkt (App) gemäß Art. 13 und 14 DSGVO.",
      lastUpdatedLabel: "Stand",
      sections: [
        {
          heading: "1. Verantwortliche Stelle",
          body: `Verantwortlich für die Verarbeitung personenbezogener Daten im SaaS-Angebot und auf der Marketing-Website:\n\n${controllerBlockDe}\n\nVertretungsberechtigte Gesellschafter: ${op.partners.join(", ")}.\nRechtsform: ${op.legalForm} (Gesellschafter haften gesamtschuldnerisch).`,
        },
        {
          heading: "2. Geltungsbereich",
          body: "Diese Erklärung gilt für die öffentliche Marketing-Website (u. a. westara.io / www.westara.io) und das SaaS-Produkt (u. a. app.westara.io), soweit wir als Verantwortliche auftreten.\n\nSelf-hosted / Sovereign-Deployments speichern Daten auf dem Server des jeweiligen Betreibers. Dort ist der Betreiber der Instanz zusätzlich oder vorrangig Verantwortlicher; diese Erklärung gilt für solche Instanzen nur, soweit wir selbst Daten verarbeiten (z. B. optionale Telemetrie, die Sie explizit aktivieren — standardmäßig nicht).",
        },
        {
          heading: "3. Welche Daten wir verarbeiten",
          body: "Je nach Nutzung können folgende Kategorien anfallen:",
          bullets: [
            "Kontodaten: E-Mail, Anzeigename, gehashte Passwörter, Sitzungs-/Auth-Metadaten, optionale Profil- und Onboarding-Angaben",
            "Sitzungs- und Sicherheitsdaten: Für jede Anmeldung speichern wir eine Sitzungskennung, Zeitpunkt der Anmeldung und der letzten Aktivität, eine Gerätebezeichnung (z. B. „Firefox · macOS“) sowie den ungefähren Ort (Stadt und Land), den unser Hosting-Anbieter aus Ihrer IP-Adresse ableitet. Ihre IP-Adresse selbst speichern wir dafür nicht. Unter „Konto & Sicherheit“ sehen Sie Ihre aktiven Sitzungen und können einzelne oder alle anderen Geräte abmelden. Melden Sie sich von einem neuen Gerät oder aus einem neuen Land an, schicken wir Ihnen eine Sicherheits-E-Mail.",
            "Inhaltsdaten der App (besonders schutzbedürftig): Haushaltsbudget, Ist-Ausgaben und -Einnahmen, Portfolio-/Transaktionsdaten, Bargeldpositionen, Bitcoin-Positionen (nur watch-only / zpub, keine privaten Schlüssel), die Sie eintragen oder importieren",
            "Integrationsgeheimnisse: API-Schlüssel optionaler Dienste (z. B. Marktdaten, xAI, eToro-Lese-Schlüssel) — verschlüsselt gespeichert",
            "Zahlungs- und Abrechnungsdaten: über Stripe (wir speichern keine vollständigen Kartendaten); Rechnungsmetadaten für handels-/steuerrechtliche Zwecke",
            "Kommunikationsdaten: Support-/Feedback-Nachrichten, die Sie uns senden; bei ausdrücklicher Einwilligung auch der Nachweis und die Zustellung optionaler Hinweise (Bildung, Produkt, Nachrichten); Feedback, das Sie in der App senden, mit der Seite, von der es kam, und Ihrem Wunsch nach einer Antwort",
            "Technische Daten: IP-Adresse, Zeitstempel, User-Agent, Fehler-/Zugriffsprotokolle im für Betrieb und Sicherheit erforderlichen Umfang",
            "Website-Präferenzen: Sprache und Darstellung (notwendige Cookies / Local Storage)",
            "Optionale Website-Analyse: Nutzungs- und Performance-Messung nur nach Einwilligung (siehe Cookies)",
            "Herkunft der Registrierung: Legen Sie über einen Link unserer Website ein Konto an, speichern wir mit Ihrem Konto, über welchen Link und welche Kampagne Sie kamen (gewählter Tarif, Linkposition, Kampagnenparameter). Zweck: die Wirksamkeit unserer Website und Kampagnen messen. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO; Sie können widersprechen (Art. 21 DSGVO). Speicherdauer: 12 Monate ab Registrierung.",
            "KI-Kontext: bei Westara fragen und KI-Einblicken der für die Anfrage vorbereitete Kontext; bei den automatischen KI-Einblicken in der Übersicht nur Art des Hinweises, Standardkategorie, Monat und berechnete Werte (siehe Abschnitt 10); bei weiteren automatischen KI-Funktionen die für die jeweilige Aufgabe nötigen Daten (z. B. Buchungstexte, Kategorien); nie ein vollständiger Export Ihres Haushalts- oder Portfoliobilds. Schlüssel oder einen Tresor-Export gibt Westara nie in den Inhalt einer KI-Anfrage. Selbst eingetippte oder eingefügte Inhalte gehen so an den KI-Anbieter, wie sie geschrieben wurden. Erkannte IBANs entfernen wir vorher; das gelingt nicht in jedem Fall",
            `Bank-Import / Open Banking (AIS): nur wenn Sie den Import aktiv verbinden; der AISP sieht die Rohbuchungen für den Abruf; Westara speichert danach Kontoliste, IBAN und Inhaber soweit die Bank sie liefert, Salden und gebuchte Umsätze über ${WESTARA_AIS_AISP_LEGAL_NAMES_DE}`,
            `Broker-API (${WESTARA_ETORO_SERVICE_NAME}): nur wenn Sie Lese-Schlüssel an einem Depot einfügen — Schlüssel verschlüsselt, Umsätze und Kassen-/Krypto-Stände im Arbeitsbereich; Schreib-Schlüssel werden abgelehnt. Kein PSD2-AIS`,
            `Broker-Schiene (${WESTARA_WEALTHAPI_SERVICE_NAME}): ausgeliefert, per Umgebungsschalter, kein PSD2-AIS — dieselbe Offenheit wie ${WESTARA_ETORO_SERVICE_NAME}; Refresh verschlüsselt; Schreiben und Orders abgelehnt`,
            `Broker-API (${WESTARA_IBKR_SERVICE_NAME}): nur wenn Sie ein Flex-Web-Service-Token und eine Abfrage-ID an einem Depot einfügen — Token verschlüsselt, Umsätze und Kassenstände im Arbeitsbereich; kein PSD2-AIS und kein MCP. Orders werden abgelehnt`,
          ],
        },
        {
          heading: "4. Besondere Sensibilität von Haushalts- und Finanzdaten",
          body: "Haushaltsbudget, Transaktionen, Portfolios und verwandte Inhalte sind wirtschaftlich und persönlich hochsensibel. Wir behandeln sie mit erhöhter Sorgfalt:",
          bullets: [
            "Ihre Konto- und Finanzdaten werden bei der Übertragung per TLS verschlüsselt und bei unseren Hosting- und Datenbankanbietern verschlüsselt gespeichert. Die anonyme Reichweitenmessung (Umami) betreiben wir auf einem eigenen Server; sie enthält keine Konto- oder Finanzdaten.",
            "Mandantentrennung (tenant isolation) und row-level security, soweit technisch umgesetzt",
            "Keine Nutzung dieser Inhaltsdaten für Werbung, Profiling für Dritte oder Verkauf",
            "Zugriff durch Personal nur bei berechtigtem Support-Anlass und im erforderlichen Umfang",
            "Bitcoin: ausschließlich nicht-kustodial (watch-only / zpub); private Schlüssel und Seed-Phrasen werden von uns weder verlangt noch gespeichert",
          ],
        },
        {
          heading: "5. Zwecke und Rechtsgrundlagen",
          body: "Wir verarbeiten Daten nur, soweit eine Rechtsgrundlage greift:",
          bullets: [
            "Art. 6 Abs. 1 lit. b DSGVO — Vertragserfüllung und vorvertragliche Maßnahmen (Konto, App-Funktionen, Abonnement, Support, Datenexport); Anfragen über Ihren eigenen xAI-Schlüssel (siehe Abschnitt 10); Bearbeitung und, auf Wunsch, Beantwortung Ihres Feedbacks (lit. b und f).",
            "Anzeige und Verwaltung Ihrer aktiven Sitzungen sowie Sicherheits-E-Mails bei neuen Anmeldungen (Art. 6 Abs. 1 lit. b DSGVO; ergänzend lit. f, Schutz Ihres Kontos vor unbefugtem Zugriff)",
            "Art. 6 Abs. 1 lit. c DSGVO — rechtliche Pflichten (z. B. handels-/steuerrechtliche Aufbewahrung von Rechnungsdaten)",
            "Art. 6 Abs. 1 lit. f DSGVO — berechtigte Interessen an sicherem Betrieb, Missbrauchsprävention, Fehleranalyse und Produktverbesserung in aggregierter/anonymisierter Form (Abwägung: Schutz der Systeme vs. Persönlichkeitsrechte; minimale Protokollierung); automatische KI-Funktionen wie die Formulierung der Hinweise „Neu für dich“ in der Übersicht (Widerspruch nach Art. 21 DSGVO je Mitglied in der App unter Integrationen → KI-Plattform) und die Kategorisierung neuer Bankbuchungen oder die tägliche Watchlist-Zusammenfassung (Widerspruch nach Art. 21 DSGVO für den Haushalt an legal@westara.io)",
            "Art. 6 Abs. 1 lit. a DSGVO — Einwilligung, insbesondere für optionale Analyse-Cookies, optionale Hinweise per E-Mail (Bildung, Produkt, Nachrichten) nach Double-Opt-in und freiwillige Integrationen, soweit nicht bereits vertraglich erforderlich; Widerruf jederzeit mit Wirkung für die Zukunft",
          ],
        },
        {
          heading: "6. Hosting, Empfänger und Auftragsverarbeiter",
          body: "Logo.dev. Firmenlogos zu Ihren Positionen rufen wir über unseren eigenen Server vom Dienst Logo.dev (Logodev, Inc., USA) ab und speichern sie zwischen. Dabei werden keine personenbezogenen Daten von Ihnen an Logo.dev übermittelt, insbesondere nicht Ihre IP-Adresse.\n\nZur Bereitstellung nutzen wir sorgfältig ausgewählte Dienstleister. Soweit sie personenbezogene Daten in unserem Auftrag verarbeiten, stützen wir uns auf Verträge zur Auftragsverarbeitung gemäß Art. 28 DSGVO bzw. die standardisierten Data Processing Agreements (DPAs) der Anbieter und pflegen ein internes Verzeichnis der eingesetzten Verarbeiter. Typische Empfänger:",
          bullets: [
            "Vercel Inc. — Hosting und Auslieferung der Website/App (Edge/CDN); optionale Web Analytics und Speed Insights nur mit Einwilligung",
            "Neon, Inc. — PostgreSQL-Datenbank für das SaaS-Produkt; Produktionsdaten werden in der EU gehostet (typischerweise AWS eu-central-1 / Frankfurt oder eine andere konfigurierte EU-Region)",
            "Stripe, Inc. / Stripe Payments Europe Limited — Kartenzahlungen und Abonnements (teilweise eigenständige Verantwortlichkeit für Zahlungsdaten)",
            "Resend (E-Mail-Versand) — Für den Versand von E-Mails nutzen wir Resend, Plus Five Five, Inc., 2261 Market Street #5039, San Francisco, CA 94114, USA. Darüber versenden wir Transaktions-E-Mails (z. B. Anmeldung, Bestätigungen, Kontohinweise; Art. 6 Abs. 1 lit. b DSGVO) und – nur mit Ihrer Einwilligung – unseren Newsletter, das sind die optionalen Notizen in Abschnitt 21 (Art. 6 Abs. 1 lit. a DSGVO). Verarbeitet werden E-Mail-Adresse, ggf. Name und technische Versanddaten. Mit Resend besteht ein Vertrag zur Auftragsverarbeitung (Art. 28 DSGVO); Übermittlungen in die USA erfolgen auf Grundlage des Angemessenheitsbeschlusses der EU-Kommission zum EU-U.S. Data Privacy Framework (Art. 45 DSGVO), für den Resend zertifiziert ist, sowie ergänzend der EU-Standardvertragsklauseln (Art. 46 Abs. 2 lit. c DSGVO; Durchführungsbeschluss (EU) 2021/914). Die Verarbeitung erfolgt überwiegend in den USA; nach Vertragsende löscht Resend die Daten innerhalb von 90 Tagen.",
            "xAI — KI-Funktionen: wenn Sie „Westara fragen“ oder KI-Einblicke nutzen, und automatisch bei bestimmten KI-Funktionen (z. B. Formulierung der Hinweise „Neu für dich“ in der Übersicht, Kategorisierung neuer Bankbuchungen, tägliche Watchlist-Zusammenfassung); jeweils nur die für die Aufgabe nötigen Daten. Den automatischen KI-Einblicken in der Übersicht kann jedes Mitglied für sich in der App unter Integrationen → KI-Plattform widersprechen; den übrigen automatischen Funktionen unter legal@westara.io, dann schalten wir sie für den ganzen Haushalt ab.",
            "xAI (eigener Schlüssel) — nur wenn Sie selbst einen xAI-API-Schlüssel hinterlegen: Wir übermitteln Anfragen, die nur Daten enthalten, die Sie selbst in Westara führen, in Ihrem Auftrag an xAI. xAI handelt dabei nicht als unser Auftragsverarbeiter; es gelten Ihr eigener Vertrag mit xAI und dessen Bedingungen, auch zur Speicherung.",
            "Sentry (Functional Software, Inc.) — Fehlerüberwachung der Anwendung; Ereignisse werden bereinigt; keine Session Replay",
            "Google LLC — optionale Google-Anmeldung nur in der Cloud (SaaS); der Anbieter erfährt, dass Sie Westara nutzen",
            "Apple Inc. — optionale Anmeldung mit Apple nur in der Cloud (SaaS); „Hide My Email“ kann eine Relay-Adresse statt Ihres Postfachs teilen",
            `${WESTARA_AIS_AISP_LEGAL_NAMES_DE} (von der ${WESTARA_AIS_AISP_SUPERVISOR} beaufsichtigte AISPs, EWR) — optionaler PSD2-Bankabruf nur, wenn Sie ihn verbinden und der Tarif ihn freischaltet; der AISP sieht die Rohbuchungen für den Abruf; Datei-Import (CSV/CAMT) nutzt keinen AISP`,
            `${WESTARA_ETORO_SERVICE_NAME} — optionale Depot-Verbindung (nur Lese-Schlüssel), wenn Sie sie einrichten; ${WESTARA_ETORO_SERVICE_NAME} bleibt für das Brokerkonto verantwortlich; wir speichern die zurückgegebenen Portfoliodaten`,
            `${WESTARA_WEALTHAPI_SERVICE_NAME} — ausgelieferte, per Umgebungsschalter gesteuerte Broker-Schiene (kein PSD2-AIS), wenn Sie sie verbinden; Refresh verschlüsselt gespeichert; Schreiben und Orders abgelehnt; wir speichern die zurückgegebenen Portfoliodaten`,
            "PostHog (Produktanalyse) — Um Westara zu verbessern, werten wir die Nutzung der App aus, z. B. welche Funktionen genutzt werden. Dafür nutzen wir PostHog, PostHog, Inc., 2261 Market St., #4008, San Francisco, CA 94114, USA, mit Datenhaltung in der EU (Frankfurt). Wir übermitteln nur pseudonyme Nutzungsereignisse mit einer pseudonymisierten (gehashten) Kennung – keine E-Mail-Adresse, keinen Namen, keine IP-Adresse und keine Buchungsinhalte. Rechtsgrundlage ist unser berechtigtes Interesse an einer funktionierenden, nutzerfreundlichen App (Art. 6 Abs. 1 lit. f DSGVO). Mit PostHog besteht ein Vertrag zur Auftragsverarbeitung (Art. 28 DSGVO); für einen möglichen Zugriff aus den USA gelten die EU-Standardvertragsklauseln (Art. 46 DSGVO). Die Daten werden nach 12 Monaten gelöscht, bei Löschung Ihres Kontos früher. Sie können der Auswertung jederzeit widersprechen (Art. 21 DSGVO), per E-Mail an legal@westara.io.",
          ],
        },
        {
          heading: "7. Drittlandtransfers (insbesondere USA / xAI)",
          body: "Einige Anbieter haben Sitz oder Unterauftragsverarbeiter in den USA oder anderen Drittländern außerhalb des EWR. Soweit kein Angemessenheitsbeschluss greift, stützen wir Transfers auf geeignete Garantien nach Art. 46 DSGVO — insbesondere EU-Standardvertragsklauseln (SCCs) — und ergänzende technische und organisatorische Maßnahmen (Verschlüsselung, Zugriffsbeschränkung, Datenminimierung).\n\nUnser KI-Anbieter (xAI) verarbeitet Daten in den USA. Daten gehen dorthin, wenn Sie „Westara fragen“ oder KI-Einblicke nutzen, und automatisch bei bestimmten KI-Funktionen, zum Beispiel bei der Formulierung der Hinweise „Neu für dich“ in der Übersicht, der Kategorisierung neuer Bankbuchungen oder der täglichen Watchlist-Zusammenfassung. Für jede Aufgabe senden wir nur die Daten, die sie braucht — niemals einen vollständigen Export Ihres Haushalts-, Budget- oder Portfoliobilds. Buchungstexte und Namen von Zahlungsempfängern können enthalten sein. Den automatischen KI-Einblicken in der Übersicht kann jedes Mitglied für sich in der App unter Integrationen → KI-Plattform widersprechen; den übrigen automatischen KI-Funktionen können Sie jederzeit per E-Mail an legal@westara.io widersprechen, wir schalten sie dann für Ihren Haushalt ab. Bei einem eigenen Schlüssel übermitteln wir in Ihrem Auftrag unter Ihrem eigenen Vertrag mit xAI. Details zu Unterauftragsverarbeitern ergeben sich aus den jeweiligen Anbieter-DPAs.\n\nDie Fehlerüberwachung (Sentry) kann einen US-Anbieter einbeziehen; Ereignisse werden bereinigt, Session Replay wird nicht genutzt.\n\nOptionale Anmeldung mit Google oder Apple in der Cloud (SaaS) ist eine Übermittlung an einen US-Identitätsanbieter, nur wenn Sie diese Schaltfläche wählen. Self-hosted / Sovereign bietet kein Social Login.\n\nOptionale Broker-APIs (eToro, WealthAPI) rufen bei Verbindung die öffentliche API des Anbieters auf. Der Broker bzw. die Schiene ist für das Depot eigenständig verantwortlich; es kann Infrastruktur außerhalb des EWR genutzt werden, nach den Bedingungen des Anbieters.",
        },
        {
          heading: "8. Bank-Import, Open Banking (AIS) und Broker-APIs",
          body: `Der primäre Bank-Import ist Datei-Import (CSV/CAMT) durch Sie. Datei-Import nutzt keinen AISP — das ist der private Weg ohne lizenzierten Leser. Ein optionaler Live-Abruf (PSD2 AIS) erfolgt über ${WESTARA_AIS_AISP_LEGAL_NAMES_DE}, lizenzierte Account-Information-Service-Anbieter (AISPs) im EWR unter Aufsicht der ${WESTARA_AIS_AISP_SUPERVISOR}, nur auf Ihre Initiative und Bank-Freigabe, und nur wenn der Tarif die Funktion freischaltet.\n\nWestara ist kein AISP. Wir halten keine PSD2-Zertifikate, führen keine starke Kundenauthentifizierung bei Ihrer Bank durch und speichern keine Online-Banking-Passwörter, PINs oder TANs. Der AISP, der den Abruf ausführt (${WESTARA_AIS_AISP_LEGAL_NAMES_DE}), sieht die Rohbuchungen, die für diesen Abruf nötig sind. Nach Ihrer Freigabe bei der Bank empfangen und speichern wir in Ihrem Mandanten-Arbeitsbereich: die Kontoliste und Stammdaten (einschließlich IBAN und Kontoinhaber, soweit die Bank sie liefert), Salden und gebuchte Umsätze (Gegenpartei und Verwendungszweck). Listen in der App zeigen die letzten vier Stellen; Sie können Ihre Daten exportieren oder löschen. Zahlungskonten landen in Istwerte. Wenn die Bank auf derselben Anmeldung auch ein Wertpapierkonto liefert, landen Umsätze und Bestände in den Depotumsätzen, nicht in Istwerte. Der erste Live-Abruf umfasst etwa 90 Tage; spätere Abrufe ergänzen nur neue Tage.\n\nLive-Open-Banking in der Cloud oder auf einer Self-hosted- / Sovereign-Installation ist kein „Westara-blinder“ Weg: der AISP sieht weiterhin die Rohbuchungen, und Westara speichert weiterhin die freigegebene Liste, Salden und gebuchten Umsätze. Self-hosted / Sovereign bleibt dateibasiert, sofern Sie nicht selbst Live-AIS anbinden.\n\nDie Bankverbindung in der App zu trennen stoppt neue Abrufe und widerruft die Live-Anmeldung. Gespeicherte Istwerte, Depotumsätze und Westara-Konten bleiben, sofern Sie nicht das optionale Löschen der importierten Open-Banking-Zeilen auf diesen Konten wählen, oder bis Sie sie in der App löschen oder Ihr Westara-Konto löschen. Datei-Import bleibt möglich.\n\nDer AISP, der den Abruf ausführt (${WESTARA_AIS_AISP_LEGAL_NAMES_DE}), ist für die Bankschnittstelle und die Zustimmung unter der eigenen AISP-Lizenz eigenständig verantwortlich. Die Verarbeitung der an Westara gelieferten Daten folgt den mit dem Anbieter vereinbarten Vertrags- und Datenschutzbedingungen (einschließlich Art. 28 DSGVO, soweit der Anbieter als Auftragsverarbeiter tätig wird). Von Ihnen eingeladene Haushaltsmitglieder können dieselben Bücher entsprechend der Haushaltsfreigabe sehen.\n\nOptionale Broker-Verbindung (${WESTARA_ETORO_SERVICE_NAME}) ist kein PSD2-AIS. Sie fügen Lese-Schlüssel (Public / Private) von ${WESTARA_ETORO_SERVICE_NAME} an einem Depot ein. Schreib-Schlüssel werden abgelehnt und nie gespeichert. Wir verschlüsseln die Lese-Schlüssel und rufen die öffentliche API von ${WESTARA_ETORO_SERVICE_NAME} auf Ihre Initiative auf. Zurückgegebene Umsätze, Kassenstände und Krypto-Stände speichern wir im Arbeitsbereich für Depotumsätze und Bestand. ${WESTARA_ETORO_SERVICE_NAME} bleibt für das Brokerkonto eigenständig verantwortlich. Trennen löscht stets die gespeicherten Schlüssel und stoppt weitere Abrufe. Importierte ${WESTARA_ETORO_SERVICE_NAME}-Zeilen bleiben, sofern Sie nicht das optionale Löschen auf diesem Depot wählen. Schlüssel und rohe ${WESTARA_ETORO_SERVICE_NAME}-Historie gehen nicht an xAI. CSV-Import bleibt und nutzt dieselbe Zeilenidentität.\n\nOptionale Broker-Schiene (${WESTARA_WEALTHAPI_SERVICE_NAME}) ist ausgeliefert, per Umgebungsschalter und kein PSD2-AIS — dieselbe Offenheit wie ${WESTARA_ETORO_SERVICE_NAME}. Refresh-Token werden verschlüsselt gespeichert. Schreiben und Orders werden abgelehnt. Trennen löscht stets den gespeicherten Refresh und stoppt weitere Abrufe. Importierte Zeilen bleiben, sofern Sie nicht das optionale Löschen auf diesem Depot wählen. ${WESTARA_WEALTHAPI_SERVICE_NAME} bleibt für die Broker-Verbindung eigenständig verantwortlich.\n\n${WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME} ist ein zweiter lizenzierter EWR-AISP hinter demselben Adapter; angeboten wird er nur, wenn Operatoren ihn einschalten.\n\nTypischer Datenfluss: die App läuft auf Vercel; die Bücher liegen in Neon in der EU (in der Regel Frankfurt). Sie laden entweder eine Datei hoch (kein AISP) oder verbinden AIS (${WESTARA_AIS_AISP_LEGAL_NAMES_DE} sieht die Rohbuchungen). Westara fragen und die automatischen KI-Funktionen senden die für die jeweilige Aufgabe nötigen Daten an xAI. Kursanbieter liefern Markierungen.`,
        },
        {
          heading: "Typischer Datenfluss",
          body: "Cloud-Bücher liegen in der EU. Das ist Residenz plus ein Haushalts-Umschlag für restliche IBANs, Inhaber-Namen, Kontonotizen und Buchungs-Empfänger, wenn der Umschlag an ist. Das ist kein Versprechen, dass niemand die Bücher lesen kann, und keine Immunität vor ausländischem rechtmäßigem Zugriff. Self-hosted / Sovereign ist das einzige Nicht-Zugriffs-Versprechen: wir betreiben diese Datenbank nicht.",
          bullets: [
            "App (Vercel) — Website und Captain-App",
            "Bücher (Neon, EU, in der Regel Frankfurt) — Mandanten-Arbeitsbereich; restliche IBANs / Inhaber / Notizen / Empfänger mit einem Schlüssel je Haushalt versiegelt, wenn der Umschlag an ist",
            "Datei-Import (CSV / CAMT) — privater Weg; kein AISP",
            `Optionaler Live-AIS — ${WESTARA_AIS_AISP_LEGAL_NAMES_DE} sehen die Rohbuchungen`,
            "Westara fragen und automatische KI-Funktionen — die für die jeweilige Aufgabe nötigen Daten an xAI; Buchungstexte und Empfängernamen können enthalten sein",
            "Kursanbieter — nur Markierungen",
          ],
        },
        {
          heading: "9. Cookies und ähnliche Technologien (TDDDG)",
          body: "Auf der Marketing-Website speichern wir:",
          bullets: [
            "Notwendig: Sprachpräferenz (captain-locale-preference) und Darstellungsmodus (captain-theme-preference / Local Storage) — erforderlich für die von Ihnen gewünschte Darstellung; Rechtsgrundlage § 25 Abs. 2 TDDDG / Art. 6 Abs. 1 lit. f bzw. b DSGVO",
            "Optional (nur nach Einwilligung): Vercel Web Analytics und Speed Insights — Reichweiten- und Performance-Messung; Rechtsgrundlage § 25 Abs. 1 TDDDG / Art. 6 Abs. 1 lit. a DSGVO. Ohne Einwilligung werden keine optionalen Analyse-Cookies geladen",
            "Einwilligung speichern wir lokal (captain.marketing.cookie-consent) als essential oder all; Sie können die Auswahl jederzeit über „Cookie-Einstellungen“ im Hinweis oder in der Fußzeile ändern",
          ],
        },
        {
          heading: "10. KI-Funktionen",
          body: "KI-Chat-Hilfe und KI-Einblicke sind tarifabhängig. Wenn Sie sie nutzen, senden wir den für die Frage vorbereiteten Kontext an unseren KI-Partner (xAI). Einen vollständigen Export Ihres Haushalts- oder Portfoliobilds senden wir nie.\n\nAutomatische KI-Einblicke in der Übersicht („Neu für dich“).\nWestara berechnet aus Ihren Daten in der gerade gewählten Ansicht (Ich, eine Person oder Alle) bis zu drei kurze Hinweise, zum Beispiel wie weit eine Ausgabenkategorie im letzten Monat über Ihrem Plan lag, was Ihre Abos im Jahr kosten. Diese Berechnung macht unsere Anwendung selbst, ohne KI. Nur damit die fertig berechneten Hinweise als Satz formuliert werden, senden wir höchstens einmal täglich je Ansicht diese Angaben an xAI: die Art des Hinweises, den Namen einer Standardkategorie, den Monat und die berechneten Beträge oder Prozentwerte. Buchungen, Namen von Zahlungsempfängern, Verträgen, Wertpapieren oder Personen, selbst angelegte Kategorienamen und Kontodaten senden wir dafür nicht. Kategorien, die Rückschlüsse auf Gesundheit, Religion, politische Meinungen, eine Gewerkschaftszugehörigkeit oder das Sexualleben zulassen können, verwenden wir für diese Hinweise nicht. In der Ansicht „Alle“ beziehen sich die Hinweise auf die Daten aller Mitglieder, die diese Ansicht umfasst.\n\nRechtsgrundlage ist unser berechtigtes Interesse, Ihnen Ihre eigenen Zahlen verständlich aufzubereiten (Art. 6 Abs. 1 lit. f DSGVO). Sie können dem jederzeit widersprechen (Art. 21 DSGVO), und zwar jedes Mitglied für sich direkt in der App mit dem Schalter „Automatische KI-Einblicke“ unter Integrationen → KI-Plattform. Dann zeigen wir die Hinweise weiter, aber nur als feste Textbausteine, und senden dafür nichts an xAI. Ihr Widerspruch gilt auch für Ihre Daten in der Ansicht „Alle“ anderer Mitglieder Ihres Haushalts. Dieser Schalter betrifft nur die Hinweise in der Übersicht, nicht die weiteren automatischen Funktionen im nächsten Absatz. Die formulierten Sätze speichern wir in Ihrem Arbeitsbereich zwischen und ersetzen sie bei der nächsten Aktualisierung; mit Ihrem Konto werden sie gelöscht.\n\nWeitere automatische KI-Funktionen.\nDie Kategorisierung neuer Bankbuchungen, Vorschläge für Budgetregeln und für die Zuordnung verbundener Bankkonten, die Zuordnung restlicher Belegpositionen und die tägliche Watchlist-Zusammenfassung senden die für die jeweilige Aufgabe nötigen Daten; Buchungstexte und Namen von Zahlungsempfängern können dabei enthalten sein. Rechtsgrundlage ist ebenfalls Art. 6 Abs. 1 lit. f DSGVO. Diese Funktionen sind eine Einstellung für den ganzen Haushalt: Widersprechen Sie unter legal@westara.io, schalten wir sie für Ihren Haushalt ab.\n\nEigener xAI-Schlüssel.\nWenn Sie einen eigenen xAI-API-Schlüssel hinterlegen, nutzen wir ihn nur für Anfragen mit Daten, die Sie selbst in Westara führen (nicht Daten anderer Haushaltsmitglieder und nicht Konten, die Sie als gemeinsam oder Partner markiert haben). Alle anderen Anfragen laufen nie über Ihren eigenen Schlüssel. Für Anfragen über Ihren Schlüssel gilt Ihr eigener Vertrag mit xAI (siehe Abschnitt 6); Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.\n\nKI-generierte Texte kennzeichnen wir in der App als solche. Weitere Hinweise stehen in der Hilfe (Grok / Datenschutz). Sie können Chat-Verläufe in der App löschen, soweit die Funktion dies vorsieht. KI-Ausgaben sind unverbindliche Hilfestellungen und keine Finanz-, Anlage-, Steuer-, Rechts- oder Versicherungsberatung.",
        },
        {
          heading: "11. Speicherdauer",
          body: "Wir speichern personenbezogene Daten nur so lange, wie es für die Zwecke erforderlich ist:",
          bullets: [
            "Kontodaten und App-Inhalte: solange das Konto besteht und die Funktionen es erfordern",
            "Sitzungs- und Sicherheitsdaten: solange die Sitzung aktiv ist, danach 30 Tage ab Abmeldung oder letzter Aktivität",
            "Versandnachweis der Sicherheits-E-Mails: höchstens 90 Tage",
            "Nach Kontolöschung: Löschung oder Anonymisierung innerhalb betrieblicher Fristen (in der Regel innerhalb von 30 Tagen), soweit keine gesetzlichen Aufbewahrungspflichten entgegenstehen",
            "Rechnungs- und Zahlungsbelege: typischerweise 6–10 Jahre nach handels- und steuerrechtlichen Vorgaben",
            "Sicherheits- und Zugriffsprotokolle: kurzfristig (in der Regel Tage bis wenige Wochen), sofern kein Vorfall längere Aufbewahrung erfordert",
            "Open-Banking-Umsätze (AIS): bleiben nach dem Trennen der Bankverbindung bei den App-Inhalten, sofern Sie nicht später ein getrenntes Löschen der importierten Open-Banking-Zeilen auf diesen Konten bestätigen, oder bis Sie die Zeilen in der App oder das Konto löschen",
            "eToro-Lese-Schlüssel: werden beim Trennen gelöscht. Importierte eToro-Zeilen bleiben, sofern Sie nicht das optionale Löschen auf diesem Depot wählen",
            "WealthAPI-Refresh: wird beim Trennen gelöscht. Importierte WealthAPI-Zeilen bleiben, sofern Sie nicht das optionale Löschen auf diesem Depot wählen",
            "IBKR-Flex-Token: wird beim Trennen gelöscht. Importierte IBKR-Zeilen bleiben, sofern Sie nicht das optionale Löschen auf diesem Depot wählen",
            "Cookie-Einwilligung: bis zum Widerruf bzw. Löschen der lokalen Speicherung",
            "Einwilligung in optionale Hinweise: Nachweis (Zeitpunkt, Fassung, Quelle, Status) solange das Konto besteht und danach in betrieblichen Fristen, soweit wir die Rechtmäßigkeit nachweisen müssen",
            "Feedback aus der App: bis zur Erledigung, höchstens 12 Monate",
            "Öffentliche Hilfe-Seiten: nur der Artikel und Ja oder Nein, plus ein Hash der IP-Adresse statt der Adresse selbst. Eine neue Angabe zum selben Artikel ersetzt die alte.",
            "KI-Hinweis-Cache: bis zur nächsten Aktualisierung, spätestens mit Löschung des Kontos",
          ],
        },
        {
          heading: "12. Ihre Rechte",
          body: "Sie haben nach DSGVO insbesondere das Recht auf:",
          bullets: [
            "Auskunft (Art. 15)",
            "Berichtigung (Art. 16)",
            "Löschung (Art. 17)",
            "Einschränkung der Verarbeitung (Art. 18)",
            "Datenübertragbarkeit (Art. 20) — strukturiertes, gängiges, maschinenlesbares Format",
            "Widerspruch gegen Verarbeitungen auf Basis berechtigter Interessen (Art. 21)",
            "Widerruf einer erteilten Einwilligung mit Wirkung für die Zukunft (Art. 7 Abs. 3)",
          ],
        },
        {
          heading: "13. Wahrnehmung der Rechte",
          body: `Export und Löschung sind soweit möglich in den Kontoeinstellungen der App vorgesehen. Zusätzlich können Sie uns unter ${op.email} kontaktieren. Wir beantworten Anfragen in den gesetzlichen Fristen (in der Regel innerhalb eines Monats). Zur Identitätsprüfung können wir geeignete Nachweise verlangen.`,
        },
        {
          heading: "14. Beschwerde bei einer Aufsichtsbehörde",
          body: "Sie haben das Recht, sich bei einer Datenschutzaufsichtsbehörde zu beschweren, insbesondere in dem Mitgliedstaat Ihres gewöhnlichen Aufenthalts, Ihres Arbeitsplatzes oder des Orts des mutmaßlichen Verstoßes. Für den Sitz des Verantwortlichen in Hessen ist u. a. zuständig:\n\nDer Hessische Beauftragte für Datenschutz und Informationsfreiheit (HBDI)\nGustav-Stresemann-Ring 1\n65189 Wiesbaden\nDeutschland\nhttps://datenschutz.hessen.de",
        },
        {
          heading: "15. Kein Verkauf zu Werbezwecken",
          body: "Wir verkaufen Ihre personenbezogenen Daten nicht an Dritte für Werbung. Haushalts- und Portfolio-Inhalte dienen der Bereitstellung des Dienstes für Sie — nicht dem Aufbau von Werbeprofilen und nicht dem Verkauf an Datenbroker.",
        },
        {
          heading:
            "16. Pflicht zur Bereitstellung und Folgen der Nichtbereitstellung",
          body: "Ohne bestimmte Daten (z. B. E-Mail und Authentifizierung) können wir kein Konto und keinen Vertrag erbringen. Optionale Daten (KI, Bank-Import, Analyse-Cookies) sind nicht Voraussetzung für die reine Nutzung kostenloser Basisfunktionen der Website. Die Nichtbereitstellung optionaler Daten schränkt nur die jeweiligen optionalen Funktionen ein.",
        },
        {
          heading: "17. Automatisierte Entscheidungen",
          body: "Es findet keine ausschließlich automatisierte Entscheidung im Sinne von Art. 22 DSGVO mit Rechtswirkung oder ähnlicher erheblicher Beeinträchtigung statt. KI-Ausgaben sind Hilfestellungen und keine verbindlichen Finanz- oder Rechtsberatungen.",
        },
        {
          heading: "18. Verletzung des Schutzes personenbezogener Daten",
          body: "Im Falle einer Verletzung des Schutzes personenbezogener Daten (Data Breach) melden wir den Vorfall der zuständigen Aufsichtsbehörde gemäß Art. 33 DSGVO und — soweit erforderlich — den betroffenen Personen gemäß Art. 34 DSGVO, sofern ein voraussichtlich hohes Risiko für Ihre Rechte und Freiheiten besteht.",
        },
        {
          heading: "19. Datenschutz-Folgenabschätzung (DPIA)",
          body: "Für die Verarbeitung besonders schutzbedürftiger Haushalts- und Finanzdaten im SaaS-Kontext führen und pflegen wir eine Datenschutz-Folgenabschätzung (Art. 35 DSGVO) und aktualisieren sie bei wesentlichen Änderungen der Verarbeitung, soweit das Risiko für die Rechte und Freiheiten natürlicher Personen voraussichtlich hoch ist. Ergebnisse fließen in technische und organisatorische Maßnahmen ein. Eine Zusammenfassung kann auf Anfrage an die im Impressum genannte Adresse zur Verfügung gestellt werden, soweit keine Betriebsgeheimnisse entgegenstehen.",
        },
        {
          heading: "20. Self-hosted / Sovereign",
          body: "Self-hosted / Sovereign ist eine alternative Bereitstellung derselben App, selbst gehostet aus dem Quellcode (heute eine technische Einrichtung; ein einsatzbereites Docker-Image und das Start9-Paket sind in Arbeit). Bücher, die Westara nicht hostet, bleiben auf Ihrem Server — das ist das Nicht-Zugriff-Versprechen für diese Bücher. Optionale ausgehende Verbindungen (Kurse, AIS, KI) entscheiden Sie; Live-AIS auf einem Heimserver teilt die Rohbuchungen weiterhin mit dem AISP. Der Betreiber der Instanz ist in der Regel der primäre Verantwortliche für die dort gespeicherten Inhaltsdaten. Unsere Verantwortung beschränkt sich auf die von uns bereitgestellte Software und — falls überhaupt — von uns betriebene optionale Dienste, die Sie bewusst anbinden.",
        },
        {
          heading: "21. Optionale Notizen per E-Mail",
          body: "Wenn Sie ausdrücklich zustimmen, senden wir Ihnen gelegentlich Notizen zu Familienvermögen, Produkt und Bildung an Ihre Konto-E-Mail-Adresse. Diese Notizen sind der Newsletter dieser Erklärung. Dafür gibt es keine zweite Einwilligung. Ihr Konto funktioniert auch ohne diese Einwilligung; das Kästchen ist nicht vorausgewählt. Wir senden die Notizen erst, nachdem Sie bestätigt haben, dass die E-Mail-Adresse Ihnen gehört: Ist Ihre Adresse noch nicht bestätigt, geschieht das über den Bestätigungslink in der E-Mail zur Kontobestätigung, die dann einen Hinweis auf Ihre Anmeldung enthält; ist Ihre Adresse bereits über diesen Link bestätigt, genügt Ihr Häkchen im angemeldeten Konto (Double-Opt-in). Wurde die Adresse ohne diesen Link als bestätigt markiert, senden wir eine E-Mail mit einem Bestätigungslink, und die Notizen beginnen erst nach diesem Klick. Zum Nachweis Ihrer Einwilligung speichern wir Ihre Nutzerkennung, Zeitpunkt, Ort der Anmeldung in der App, die Version und den Wortlaut des angezeigten Einwilligungstexts sowie die Art der Bestätigung (Art. 7 Abs. 1 DSGVO), solange Sie die Notizen beziehen und danach bis zum Ablauf der Verjährungsfrist für mögliche Ansprüche (in der Regel drei Jahre zum Jahresende). Transaktions-E-Mails (Bestätigung, Anmeldung, Rechnung, Sicherheit, Einladungen) und Radar-Benachrichtigungen sind davon unabhängig. Sie können Ihre Einwilligung jederzeit im Profil oder über den Abmeldelink in einer solchen E-Mail mit Wirkung für die Zukunft widerrufen. Haushalts- und Portfoliozahlen enthalten diese Notizen nicht.",
        },
      ],
      footnote: `Formale Betreiberangaben stehen im Impressum. Bei Widersprüchen gelten Impressum, diese Erklärung und anwendbares Recht. Stand: ${op.policyVersion}.`,
    };
  }

  const enPrivacy: MarketingLegalDoc = {
    title: "Privacy policy",
    lead: "Westara is built so household financial data stays private: other households can't see your data, and we never sell it. This notice explains personal data processing on the public website (www) and the SaaS product (app) under Articles 13 and 14 GDPR.",
    lastUpdatedLabel: "Last updated",
    sections: [
      {
        heading: "1. Controller",
        body: `The controller responsible for personal data processing for the SaaS offering and marketing website is:\n\n${controllerBlockEn}\n\nManaging partners: ${op.partners.join(", ")}.\nLegal form: ${op.legalForm} (partners are jointly and severally liable under German law).`,
      },
      {
        heading: "2. Scope",
        body: "This policy covers the public marketing website (e.g. westara.io / www.westara.io) and the SaaS product (e.g. app.westara.io) where we act as controller.\n\nSelf-hosted / Sovereign deployments store data on the instance operator’s server. That operator is additionally or primarily the controller there; this policy applies to such instances only where we ourselves process data (e.g. optional telemetry you explicitly enable — off by default).",
      },
      {
        heading: "3. What data we process",
        body: "Depending on use, the following categories may apply:",
        bullets: [
          "Account data: email, display name, hashed passwords, session/auth metadata, optional profile and onboarding fields",
          'Session and security data: For each sign-in we store a session identifier, the time of sign-in and of last activity, a device label (e.g. "Firefox · macOS") and the approximate location (city and country) that our hosting provider derives from your IP address. We do not store your IP address itself for this. Under "Account & security" you can see your active sessions and sign out individual or all other devices. If you sign in from a new device or a new country, we send you a security email.',
          "In-app content (highly sensitive): household budget, actual spending and income, portfolio/transaction data, cash positions, Bitcoin balances (watch-only / zpub only — no private keys) that you enter or import",
          "Integration secrets: API keys for optional services (e.g. market data, xAI, eToro Read keys) — stored encrypted",
          "Payment and billing data: via Stripe (we do not store full card numbers); invoice metadata for commercial/tax purposes",
          "Communications: support/feedback messages you send us; with explicit consent, the record and delivery of optional notes (education, product, news); feedback you send in the app, with the page it came from and whether you want a reply",
          "Technical data: IP address, timestamps, user agent, access/error logs as needed for operations and security",
          "Website preferences: language and theme (essential cookies / local storage)",
          "Optional website analytics: usage and performance measurement only with consent (see Cookies)",
          "Sign-up source: If you create an account via a link on our website, we store with your account which link and campaign you came from (chosen plan, link position, campaign parameters). Purpose: measuring how well our website and campaigns work. Legal basis: Art. 6(1)(f) GDPR; you may object (Art. 21 GDPR). Retention: 12 months from sign-up.",
          "AI context: for Ask Westara and AI insights, the context prepared for the request; for the automatic AI insights on the Overview, only the type of note, a standard category, the month and calculated values (see section 10); for other automatic AI features, the data needed for that task (e.g. booking texts, categories); never a full export of your household or portfolio picture. Westara never puts keys or a vault export into the content of an AI request. Anything you type or paste yourself goes to the AI provider as written. IBANs we detect are removed first; this doesn't work in every case",
          `Bank import / open banking (AIS): only if you actively connect; the AISP sees raw bank lines for the read; Westara then stores the account list, IBAN and holder where the bank provides them, balances, and booked lines via ${WESTARA_AIS_AISP_LEGAL_NAMES}`,
          `Broker API (${WESTARA_ETORO_SERVICE_NAME}): only if you paste Read keys on a depot — keys encrypted, trades and cash/crypto snapshots in your workspace; Write keys are refused. Not PSD2 AIS`,
          `Broker-rail (${WESTARA_WEALTHAPI_SERVICE_NAME}): shipped, env-gated, not PSD2 AIS — same honesty as ${WESTARA_ETORO_SERVICE_NAME}; refresh encrypted; write and orders refused`,
          `Broker API (${WESTARA_IBKR_SERVICE_NAME}): only if you paste a Flex Web Service token and query ID on a depot — token encrypted, trades and cash snapshots in your workspace; not PSD2 AIS and not MCP. Orders are refused`,
        ],
      },
      {
        heading: "4. Heightened care for household and financial data",
        body: "Household budgets, transactions, portfolios and related content are economically and personally highly sensitive. We apply heightened care:",
        bullets: [
          "Your account and financial data is encrypted in transit using TLS and stored encrypted by our hosting and database providers. We run anonymous usage statistics (Umami) on our own server; they contain no account or financial data.",
          "Tenant isolation and row-level security where implemented",
          "No use of this content data for advertising, third-party profiling, or sale",
          "Staff access only for legitimate support and only as needed",
          "Bitcoin: non-custodial only (watch-only / zpub); we neither request nor store private keys or seed phrases",
        ],
      },
      {
        heading: "5. Purposes and legal bases",
        body: "We process data only where a legal basis applies:",
        bullets: [
          "Art. 6(1)(b) GDPR — performance of a contract and pre-contractual steps (account, app features, subscription, support, data export); requests made with your own xAI key (see section 10); handling your feedback and, if you wish, replying to it ((b) and (f)).",
          "Showing and managing your active sessions and sending security emails on new sign-ins (Art. 6(1)(b) GDPR; additionally (f), protecting your account against unauthorised access)",
          "Art. 6(1)(c) GDPR — legal obligations (e.g. commercial/tax retention of invoices)",
          "Art. 6(1)(f) GDPR — legitimate interests in secure operation, abuse prevention, error analysis, and product improvement in aggregate/anonymised form (balanced against your rights; minimal logging); automatic AI features such as phrasing the “New for you” notes on the Overview (objection under Art. 21 GDPR per member in the app under Integrations → AI) and sorting new bank transactions or the daily watchlist summary (objection under Art. 21 GDPR for the household at legal@westara.io)",
          "Art. 6(1)(a) GDPR — consent, in particular for optional analytics cookies, optional email notes (education, product, news) after double opt-in and voluntary integrations where not already required for the contract; withdraw anytime with effect for the future",
        ],
      },
      {
        heading: "6. Hosting, recipients and processors",
        body: "Logo.dev. We fetch company logos for your holdings from Logo.dev (Logodev, Inc., USA) through our own server and cache them. No personal data about you, including your IP address, is sent to Logo.dev.\n\nWe use carefully selected service providers. Where they process personal data on our behalf, we rely on Art. 28 GDPR processing agreements or the providers’ standard Data Processing Agreements (DPAs) and maintain an internal register of processors in use. Typical recipients:",
        bullets: [
          "Vercel Inc. — hosting and delivery of website/app (edge/CDN); optional Web Analytics and Speed Insights only with consent",
          "Neon, Inc. — PostgreSQL database for the SaaS product; production data is hosted in the EU (typically AWS eu-central-1 / Frankfurt or another configured EU region)",
          "Stripe, Inc. / Stripe Payments Europe Limited — card payments and subscriptions (partly independent controller for payment data)",
          "Resend (email delivery) — To send emails, we use Resend, Plus Five Five, Inc., 2261 Market Street #5039, San Francisco, CA 94114, USA. Through it we send transactional emails (e.g. sign-in, confirmations, account notices; Art. 6(1)(b) GDPR) and – only with your consent – our newsletter, which is the optional notes in section 21 (Art. 6(1)(a) GDPR). We process your email address, your name where applicable, and technical delivery data. We have a data processing agreement with Resend (Art. 28 GDPR); transfers to the USA are based on the European Commission’s adequacy decision on the EU-U.S. Data Privacy Framework (Art. 45 GDPR), under which Resend is certified, and additionally on the EU Standard Contractual Clauses (Art. 46(2)(c) GDPR; Implementing Decision (EU) 2021/914). Processing takes place mainly in the USA; after the end of the contract, Resend deletes the data within 90 days.",
          "xAI — AI features: when you use Ask Westara or AI insights, and automatically for certain AI features (e.g. phrasing the “New for you” notes on the Overview, sorting new bank transactions, the daily watchlist summary); only the data needed for each task. Each member can object to the automatic AI insights on the Overview for themselves in the app under Integrations → AI; you can object to the other automatic features at legal@westara.io, and we will then switch them off for the whole household.",
          "xAI (your own key) — only if you store your own xAI API key: we pass requests that contain only data you manage yourself in Westara to xAI on your instruction. For these, xAI does not act as our processor; your own agreement with xAI and its terms apply, including on retention.",
          "Sentry (Functional Software, Inc.) — application error monitoring; events are scrubbed; no session replay",
          "Google LLC — optional Google sign-in on Cloud (SaaS) only; the provider sees that you use Westara",
          "Apple Inc. — optional Sign in with Apple on Cloud (SaaS) only; Hide My Email may share a relay address instead of your mailbox",
          `${WESTARA_AIS_AISP_LEGAL_NAMES} (${WESTARA_AIS_AISP_SUPERVISOR}-supervised AISPs, EEA) — optional PSD2 bank read only if you connect it and the plan enables it; the AISP sees raw bank lines for the read; file import (CSV/CAMT) does not use an AISP`,
          `${WESTARA_ETORO_SERVICE_NAME} — optional depot connect (Read keys only) if you set it up; ${WESTARA_ETORO_SERVICE_NAME} remains responsible for the broker account; we store the portfolio data returned`,
          `${WESTARA_WEALTHAPI_SERVICE_NAME} — shipped, env-gated broker-rail (not PSD2 AIS) if you connect it; refresh stored encrypted; write and orders refused; we store the returned portfolio data`,
          "PostHog (product analytics) — To improve Westara, we analyse how the app is used, e.g. which features are used. For this we use PostHog, PostHog, Inc., 2261 Market St., #4008, San Francisco, CA 94114, USA, with data storage in the EU (Frankfurt). We only transmit pseudonymous usage events with an pseudonymised (hashed) identifier – no email address, no name, no IP address and no transaction contents. The legal basis is our legitimate interest in a working, user-friendly app (Art. 6(1)(f) GDPR). We have a data processing agreement with PostHog (Art. 28 GDPR); for any possible access from the USA, the EU Standard Contractual Clauses apply (Art. 46 GDPR). The data is deleted after 12 months, or earlier if your account is deleted. You can object to this analysis at any time (Art. 21 GDPR) by email to legal@westara.io.",
        ],
      },
      {
        heading: "7. International transfers (especially US / xAI)",
        body: "Some providers are established or use sub-processors in the United States or other third countries outside the EEA. Where an adequacy decision does not apply, we rely on appropriate safeguards under Art. 46 GDPR — in particular EU Standard Contractual Clauses (SCCs) — plus supplementary technical and organisational measures (encryption, access restriction, data minimisation).\n\nOur AI provider (xAI) processes data in the US. Data goes there when you use Ask Westara or AI insights, and automatically for certain AI features, for example phrasing the “New for you” notes on the Overview, sorting new bank transactions or the daily watchlist summary. For each task we send only the data it needs — never a full export of your household, budget, or portfolio picture. Booking texts and payee names may be included. Each member can object to the automatic AI insights on the Overview for themselves in the app under Integrations → AI; you can object to the other automatic AI features at any time by emailing legal@westara.io, and we then switch them off for your household. With your own key, we pass requests to xAI on your instruction under your own agreement with xAI. Sub-processor details appear in the providers’ DPAs.\n\nError monitoring (Sentry) may involve a US processor; events are scrubbed and session replay is not used.\n\nOptional Google or Apple sign-in on Cloud (SaaS) is a transfer to a US identity provider, only when you choose that button. Self-hosted / Sovereign does not offer social login.\n\nOptional broker APIs (eToro, WealthAPI) call the vendor’s public API when you connect. The broker or rail remains independently responsible for that account and may use infrastructure outside the EEA, under its own terms.",
      },
      {
        heading: "8. Bank import, open banking (AIS), and broker APIs",
        body: `The primary bank import is a file you upload (CSV/CAMT). File import does not use an AISP — it is a private path with no licensed reader. Optional live read (PSD2 AIS) uses ${WESTARA_AIS_AISP_LEGAL_NAMES}, licensed account information service providers (AISPs) in the EEA supervised by ${WESTARA_AIS_AISP_SUPERVISOR}, only on your initiative and bank authorisation, and only when the plan enables it.\n\nWestara is not an AISP. We do not hold PSD2 certificates, do not perform strong customer authentication with your bank, and do not store online-banking passwords, PINs, or TANs. The AISP that performs the read (${WESTARA_AIS_AISP_LEGAL_NAMES}) sees the raw bank lines needed for that read. After you approve access at the bank, we receive and store in your tenant workspace: the account list and metadata (including IBAN and account-holder name where the bank provides them), balances, and booked lines (counterpart and remittance). Lists in the product show last four digits; you can export or delete your data. Payment accounts land in Actuals. When the bank also exposes a securities account on the same login, positions and trades land in Activity, not Actuals. The first live fetch covers about 90 days; later fetches add new days only.\n\nLive Open Banking on Cloud or on a self-hosted / Sovereign install is not a “Westara-blind” path: the AISP still sees raw lines, and Westara still stores the approved list, balances, and booked lines. Self-hosted / Sovereign stays file-based unless you attach live AIS yourself.\n\nDisconnecting the bank in the app stops new fetches and revokes the live login. Stored Actuals, Activity rows, and Westara accounts remain unless you choose the optional wipe of imported Open Banking rows on those accounts, or until you delete them in the app, or until you delete your Westara account. File import stays available.\n\nThe AISP that performs the read (${WESTARA_AIS_AISP_LEGAL_NAMES}) is independently responsible for the bank interface and consent under its AISP licence. Processing of data delivered into Westara follows the contractual and privacy terms agreed with the provider (including Art. 28 GDPR where the provider acts as processor). Household members you invite may see the same books according to household sharing.\n\nOptional broker connect (${WESTARA_ETORO_SERVICE_NAME}) is not PSD2 AIS. You paste Read keys (Public / Private) from ${WESTARA_ETORO_SERVICE_NAME} on a depot. Write keys are refused and never stored. We encrypt the Read keys and call ${WESTARA_ETORO_SERVICE_NAME}’s public API on your initiative. We store the returned trades, cash snapshots, and crypto-wallet snapshots in your workspace for Activity and Holdings. ${WESTARA_ETORO_SERVICE_NAME} remains independently responsible for the broker account. Disconnect always deletes the stored keys and stops further fetches. Imported ${WESTARA_ETORO_SERVICE_NAME} rows stay unless you choose the optional wipe on that depot. Keys and raw ${WESTARA_ETORO_SERVICE_NAME} history are not sent to xAI. CSV import stays available and uses the same row identity.\n\nOptional broker-rail (${WESTARA_WEALTHAPI_SERVICE_NAME}) is shipped, env-gated, and not PSD2 AIS — the same honesty shape as ${WESTARA_ETORO_SERVICE_NAME}. Refresh tokens are stored encrypted. Write access and orders are refused. Disconnect always deletes the stored refresh and stops further fetches. Imported rows stay unless you choose the optional wipe on that depot. ${WESTARA_WEALTHAPI_SERVICE_NAME} remains independently responsible for the broker connection.\n\n${WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME} is a second licensed EEA AISP behind the same adapter; it is offered only when operators enable it.\n\nTypical data flow: the app runs on Vercel; books are stored in Neon in the EU (typically Frankfurt). You either upload a file (no AISP) or connect AIS (${WESTARA_AIS_AISP_LEGAL_NAMES} sees the raw lines). Ask Westara and the automatic AI features send the data each task needs to xAI. Price vendors supply marks.`,
      },
      {
        heading: "Typical data flow",
        body: "Cloud books live in the EU. That is residency plus a household envelope for leftover IBANs, holder names, account notes, and booking payee when the envelope is on. It is not a promise that nobody can read the books, and it is not immunity from foreign lawful access. Self-hosted / Sovereign is the only non-access promise: we do not operate that database.",
        bullets: [
          "App (Vercel) — website and captain app",
          "Books (Neon, EU, typically Frankfurt) — tenant workspace; leftover IBANs / account holder / notes / payee sealed with a per-household key when the envelope is on",
          "File import (CSV / CAMT) — private path; no AISP",
          `Optional live AIS — ${WESTARA_AIS_AISP_LEGAL_NAMES} see the raw bank lines`,
          "Ask Westara and automatic AI features — the data each task needs, to xAI; booking texts and payee names may be included",
          "Price vendors — marks only",
        ],
      },
      {
        heading: "9. Cookies and similar technologies (TDDDG)",
        body: "On the marketing website we store:",
        bullets: [
          "Essential: language preference (captain-locale-preference) and display mode (captain-theme-preference / local storage) — required for the experience you request; § 25(2) TDDDG / Art. 6(1)(f) or (b) GDPR",
          "Optional (consent only): Vercel Web Analytics and Speed Insights — reach and performance measurement; § 25(1) TDDDG / Art. 6(1)(a) GDPR. Optional analytics cookies are not loaded without consent",
          "We store your choice locally (captain.marketing.cookie-consent) as essential or all; you can change it anytime via Cookie settings in the banner or footer",
        ],
      },
      {
        heading: "10. AI features",
        body: "AI chat help and AI insights are plan-dependent. When you use them, the context prepared for the question is sent to our AI partner (xAI). We never send a full export of your household or portfolio picture.\n\nAutomatic AI insights on the Overview (“New for you”).\nWestara calculates up to three short notes from your data in the view you have selected (Me, one person or All), for example how far a spending category was over your plan last month, what your subscriptions cost per year. Our application does this calculation itself, without AI. Only so that these finished notes can be phrased as a sentence, we send xAI the following, at most once a day per view: the type of note, the name of a standard category, the month and the calculated amounts or percentages. We do not send transactions, names of payees, contracts, securities or people, category names you created yourself, or account data for this. We do not use categories that may reveal health, religion, political opinions, trade-union membership or sex life for these notes. In the All view, the notes refer to the data of all members that view covers.\n\nThe legal basis is our legitimate interest in presenting your own figures clearly (Art. 6(1)(f) GDPR). Each member can object at any time (Art. 21 GDPR) for themselves, directly in the app with the “Automatic AI insights” switch under Integrations → AI. We will then still show the notes, but only as fixed text, and send nothing to xAI for them. Your objection also covers your data in other household members’ All view. This switch only covers the notes on the Overview, not the other automatic features in the next paragraph. We keep the phrased sentences as a cache in your workspace and replace them at the next refresh; they are deleted with your account.\n\nOther automatic AI features.\nSorting new bank transactions, suggestions for budget rules and for matching connected bank accounts, assigning leftover receipt items, and the daily watchlist summary send the data needed for that task; transaction texts and payee names may be included. The legal basis is also Art. 6(1)(f) GDPR. These features are one setting for the whole household: if you object at legal@westara.io, we switch them off for your household.\n\nYour own xAI key.\nIf you store your own xAI API key, we use it only for requests with data you manage yourself in Westara (not other household members’ data and not accounts you have marked as joint or partner). All other requests never use your own key. Requests made with your key are governed by your own agreement with xAI (see section 6); the legal basis is Art. 6(1)(b) GDPR.\n\nWe label AI-generated text in the app. See Help (Grok / privacy) for more. You may clear chat history in the app where the feature allows. AI outputs are non-binding assistance only — not financial, investment, tax, legal or insurance advice.",
      },
      {
        heading: "11. Retention",
        body: "We retain personal data only as long as needed for the purposes:",
        bullets: [
          "Account and app content: while the account exists and features require it",
          "Session and security data: while the session is active, then 30 days after sign-out or last activity",
          "Records of security emails sent: at most 90 days",
          "After account deletion: delete or anonymise within operational windows (typically within 30 days), unless legal retention applies",
          "Invoices and payment records: typically 6–10 years under commercial and tax law",
          "Security and access logs: short-term (usually days to a few weeks) unless an incident requires longer retention",
          "Open Banking (AIS) bookings: remain with app content after you disconnect the bank, unless you later confirm a separate delete of imported Open Banking rows on those accounts, or until you delete the lines in the app or delete the account",
          "eToro Read keys: deleted on Disconnect. Imported eToro rows stay unless you choose the optional wipe on that depot",
          "WealthAPI refresh: deleted on Disconnect. Imported WealthAPI rows stay unless you choose the optional wipe on that depot",
          "IBKR Flex token: deleted on Disconnect. Imported IBKR rows stay unless you choose the optional wipe on that depot",
          "Cookie consent: until withdrawn or local storage is cleared",
          "Optional notes consent: the proof record (time, wording version, source, status) while the account exists and afterwards within operational windows where we must demonstrate lawfulness",
          "In-app feedback: until handled, at most 12 months",
          "Public help pages: only the article and yes or no, plus a hash of the IP address instead of the address. A new vote on the same article replaces the old one.",
          "AI note cache: until the next refresh, at the latest when your account is deleted",
        ],
      },
      {
        heading: "12. Your rights",
        body: "Under the GDPR you have the right to:",
        bullets: [
          "Access (Art. 15)",
          "Rectification (Art. 16)",
          "Erasure (Art. 17)",
          "Restriction of processing (Art. 18)",
          "Data portability (Art. 20) — structured, commonly used, machine-readable format",
          "Object to processing based on legitimate interests (Art. 21)",
          "Withdraw consent with effect for the future (Art. 7(3))",
        ],
      },
      {
        heading: "13. Exercising your rights",
        body: `Export and delete controls are available in product account settings where possible. You may also contact us at ${op.email}. We respond within statutory timeframes (typically within one month). We may request suitable proof of identity.`,
      },
      {
        heading: "14. Complaints to a supervisory authority",
        body: "You may lodge a complaint with a supervisory authority, in particular in your Member State of habitual residence, place of work, or place of the alleged infringement. For the controller’s seat in Hesse (Germany), the competent authority includes:\n\nThe Hessian Commissioner for Data Protection and Freedom of Information (HBDI)\nGustav-Stresemann-Ring 1\n65189 Wiesbaden\nGermany\nhttps://datenschutz.hessen.de",
      },
      {
        heading: "15. No sale for advertising",
        body: "We do not sell your personal data to third parties for advertising. Household and portfolio content is processed to provide the service to you — not to build advertising profiles and not to sell to data brokers.",
      },
      {
        heading:
          "16. Obligation to provide data and consequences of not providing",
        body: "Without certain data (e.g. email and authentication) we cannot provide an account or contract. Optional data (AI, bank import, analytics cookies) is not required for basic free use of the marketing website. Not providing optional data only limits the respective optional features.",
      },
      {
        heading: "17. Automated decision-making",
        body: "We do not make solely automated decisions under Art. 22 GDPR that produce legal effects or similarly significant effects. AI outputs are assistance only and are not binding financial or legal advice.",
      },
      {
        heading: "18. Personal data breach",
        body: "In the event of a personal data breach we notify the competent supervisory authority under Art. 33 GDPR and — where required — affected individuals under Art. 34 GDPR if the breach is likely to result in a high risk to your rights and freedoms.",
      },
      {
        heading: "19. Data protection impact assessment (DPIA)",
        body: "For processing of highly sensitive household and financial data in the SaaS context we maintain a data protection impact assessment (Art. 35 GDPR) and update it when processing changes materially, where the risk to natural persons’ rights and freedoms is likely to be high. Outcomes feed technical and organisational measures. A summary may be provided on request to the imprint address where trade secrets do not preclude disclosure.",
      },
      {
        heading: "20. Self-hosted / Sovereign",
        body: "Self-hosted / Sovereign is an alternative deployment of the same app, self-hosted from source (technical setup today; a ready-to-run Docker image and the Start9 package are in progress). Books Westara does not host stay on your server — that mode is the non-access promise for those books. Optional outbound connections (live prices, AIS, AI) are your choice; live AIS on a home server still shares raw bank lines with the AISP. The instance operator is usually the primary controller for content data stored there. Our responsibility is limited to the software we provide and — if any — optional services we operate that you deliberately connect.",
      },
      {
        heading: "21. Optional notes by email",
        body: "If you expressly consent, we send you occasional notes on family wealth, the product, and education to your account email address. These notes are the newsletter in this policy. There is no second consent for them. Your account also works without this consent; the box is not pre-ticked. We send the notes only after you have confirmed that the email address belongs to you: if your address is not yet confirmed, that happens through the confirmation link in the account-verification email, which then includes a notice of your signup; if your address is already confirmed by that link, your tick in the signed-in account is enough (double opt-in). If the address was marked confirmed without that link, we send one email with a confirmation link, and the notes start only after that click. To prove your consent we store your user id, the time, the place of signup in the app, the version and the wording of the consent text shown, and the confirmation method (Art. 7(1) GDPR), for as long as you receive the notes and afterwards until the limitation period for possible claims ends (usually three years, to the end of the year). Transactional emails (verification, sign-in, invoices, security, invites) and Radar notifications are separate from this. You may withdraw your consent at any time in your profile or via the unsubscribe link in such an email, with effect for the future. These notes do not contain household or portfolio figures.",
      },
    ],
    footnote: `Formal provider identity appears in the imprint. In case of conflict, the imprint, this policy, and applicable law prevail. Last updated: ${op.policyVersion}.`,
  };
  return enPrivacy;
}

function withReferralPrivacy(
  doc: MarketingLegalDoc,
  locale: MarketingLocale,
): MarketingLegalDoc {
  const extra = referralPrivacyFor(locale);
  const sections = doc.sections.map((section) => {
    const heading = section.heading.trim();
    const add = heading.startsWith("3.")
      ? extra.dataBullet
      : heading.startsWith("5.")
        ? extra.purposeBullet
        : heading.startsWith("11.")
          ? extra.retentionBullet
          : null;
    if (!add) return section;
    if (section.bullets?.some((bullet) => bullet === add)) return section;
    if (section.bullets) {
      return { ...section, bullets: [...section.bullets, add] };
    }
    return { ...section, body: `${section.body}\n\n${add}` };
  });
  if (!sections.some((section) => section.heading.startsWith("22."))) {
    sections.push({ heading: extra.heading, body: extra.body });
  }
  return { ...doc, sections };
}

/** Privacy policy plus audience measurement, referral, and the MCP section. */
export function marketingPrivacyCopy(
  locale: MarketingLocale,
  op: MarketingLegalOperator = DEFAULT_MARKETING_LEGAL_OPERATOR,
): MarketingLegalDoc {
  return appendMcpConnectorSection(
    withReferralPrivacy(
      appendAudienceMeasurement(marketingPrivacyCopyDraft(locale, op), locale),
      locale,
    ),
    "privacy",
    locale,
  );
}

// —— Terms / AGB + withdrawal ——————————————————————————————————————————

function marketingTermsCopyBody(
  locale: MarketingLocale,
  op: MarketingLegalOperator = DEFAULT_MARKETING_LEGAL_OPERATOR,
): MarketingLegalDoc {
  const bodyLocale = resolveMarketingLegalBodyLocale(locale);
  const phonePublic = publicLegalPhone(op.phone);
  const translatedTerms = marketingTermsFromLocale(bodyLocale, op, phonePublic);
  if (translatedTerms) return translatedTerms;
  if (bodyLocale === "fr") {
    return marketingTermsCopyFr(op, phonePublic);
  }
  if (bodyLocale === "ru") {
    return {
      title: "Условия использования",
      lead: "Эти условия регулируют использование сайта и SaaS-продукта Westara между вами и поставщиком.",
      lastUpdatedLabel: "Обновлено",
      sections: [
        {
          heading: "1. Поставщик и сфера действия",
          body: `Поставщик — ${op.operatorName}, Inhaber ${joinPartnersWith(op.partners, "und")}, ${op.addressLines.join(", ")} (бренд: ${op.serviceName}; правовая форма: ${op.legalForm}). Эти условия применяются к публичному сайту и облачному SaaS. Для установок Self-hosted / Sovereign могут действовать отдельные лицензионные условия; оператор экземпляра отвечает за работу там.`,
        },
        {
          heading: "2. Описание услуги",
          body: "Westara даёт программные инструменты для личного обзора домашнего бюджета, расходов и инвестиционных активов (в том числе брокерский счёт, деньги, Bitcoin — если открыто). Состав функций зависит от выбранного тарифа и описан на странице тарифов и в аккаунте. Мы можем изменять функции по уважительной причине (например, безопасность, изменение законодательства, техническое развитие); дополнительных расходов для вас это не влечёт, и мы сообщаем об этом ясно и понятно. Если изменение более чем незначительно ухудшает ваш доступ или пригодность сервиса к использованию, мы заблаговременно сообщаем об этом на долговременном носителе; в этом случае вы можете бесплатно расторгнуть договор в течение 30 дней после получения сообщения или после изменения, в зависимости от того, что наступит позже.",
        },
        {
          heading:
            "3. Нет финансовой, инвестиционной, налоговой или юридической консультации",
          body: "Westara — программа для организации и отображения ваших данных. Мы не оказываем инвестиционную консультацию, управление портфелем, налоговую или юридическую консультацию. Показатели, графики, оповещения и выводы ИИ — необязательная помощь и не заменяют профессиональный совет. Решения остаются за вами. Ещё раз: выводы ИИ и продукта не являются рекомендацией покупать, продавать или держать финансовые инструменты или криптоактивы.",
        },
        {
          heading: "4. Bitcoin и крипто — без хранения (non-custody)",
          body: "Если функции Bitcoin или крипто открыты, они служат только обзору (например watch-only через zpub или ручные позиции). Мы не храним приватные ключи, seed-фразы и криптоактивы и не можем авторизовать, отправить или отменить ончейн-транзакции. Безопасность кошельков и ключей — только ваша ответственность.",
        },
        {
          heading: "5. Регистрация и аккаунт",
          body: "Для приложения нужен аккаунт. Вы обязаны указывать достоверные сведения, хранить доступ в тайне и сразу сообщать нам о злоупотреблении. Регистрация на этапе раннего доступа может быть ограничена или только по приглашению. Вы отвечаете за правомерность импортированных или введённых данных (включая банковские и брокерские).",
        },
        {
          heading: "6. Тарифы, цены и оплата",
          body: "Доступны бесплатные и платные тарифы. Цены для новых договоров указаны на странице тарифов и являются окончательными. Как малое предприятие в соответствии с § 19 UStG, мы не взимаем НДС и поэтому не указываем его.\n\nДля действующей подписки действует цена, согласованная при заключении договора. Повышение цены для вашей действующей подписки вступает в силу, только если вы прямо с ним согласитесь (например, нажав «Согласиться с новой ценой»). Молчание или дальнейшее использование не считаются согласием. Если вы не согласитесь, подписка продолжится по прежней цене; в этом случае мы можем расторгнуть её только в обычном порядке с уведомлением за один месяц до конца соответствующего расчётного периода. Снижение цен мы передаём вам.\n\nЦена основателя. Для подписок на тарифы Solo или «Семья», оформленных до 31.12.2026 включительно, цены, указанные для этого тарифа при оформлении (помесячная и годовая оплата), действуют как цена основателя, пока подписка продолжается без перерыва. Переход между помесячной и годовой оплатой в рамках того же тарифа не затрагивает цену основателя; в этом случае действует цена основателя нового расчётного периода. При переходе на другой тариф, при окончании подписки (в том числе в результате расторжения или перехода на бесплатный тариф) или при её передаче цена основателя прекращается; после этого действуют цены, установленные на тот момент. Неудавшийся платёж, погашенный до того, как подписка из-за него закончится, не считается перерывом. Изменения состава участников подписки «Семья» не влияют на цену основателя.\n\nРасчёт и оплата идут через Stripe (карта). Повышение, понижение и отмену вы ведёте в аккаунте, если это открыто.\n\nСмена платных тарифов (например Solo и «Семья») запускается в аккаунте. При оплате картой (Stripe) функции целевого тарифа действуют с подтверждения; неиспользованное время прежнего тарифа засчитывается пропорционально: при повышении — в оставшуюся плату текущего периода, при понижении — как кредит на следующем счёте. Смена тарифа не возвращает деньги на исходное средство оплаты (карту). Переход на Solo требует, чтобы состав дома укладывался в лимит Solo (один человек).\n\nЗаконное право отказа (пункт 9) сохраняется и не даёт права на пропорциональный возврат при смене тарифа в течение срока договора.",
        },
        {
          heading: "7. Пробные периоды",
          body: "Если предлагается бесплатный пробный период (например 34 дня), действуют условия страницы тарифов. После пробы доступ к платным функциям может прекратиться, если не начата платная подписка. «Без карты» действует только там, где это прямо заявлено и так реализовано.",
        },
        {
          heading: "8. Срок, автоматическое продление и отмена",
          body: "Бесплатное использование можно прекратить в любой момент удалением аккаунта. Платные месячные карточные подписки (Stripe) идут выбранный период и автоматически продлеваются на тот же период, как согласовано при оплате и допускается законом, пока вы не отмените. По истечении согласованного срока годовые подписки продолжаются на неопределённый срок и могут быть расторгнуты в любое время с уведомлением за один месяц; предоплаченные суммы за время после окончания договора мы возвращаем пропорционально.\n\nОтмена: при оплате картой вы обычно можете в любой момент отменить к концу текущего периода через кнопку «Расторгнуть договоры здесь» на нашем сайте или в аккаунте. После действительной отмены платный доступ заканчивается с истечением оплаченного периода; до тех пор оплаченные функции остаются доступны, если не согласовано иное. Отмена к концу периода не даёт права на пропорциональный возврат уже уплаченных сумм, кроме годовой подписки после согласованного срока. Право на внеочередное расторжение по уважительной причине сохраняется. Перед продлением мы указываем на автоматическое продление при оплате и в отображении тарифа/аккаунта, если это применимо.",
        },
        {
          heading: "9. Право отказа для потребителей (дистанционный договор)",
          body: "Если вы потребитель с местом жительства в ЕС/ЕЭЗ, при договорах вне торговых помещений и дистанционных договорах вам как правило принадлежит право отказа. Смена тарифа внутри действующей подписки (например «Семья» на Solo) не является отказом и не даёт права на возврат на средство оплаты.",
          bullets: [
            "Срок отказа: 14 дней со дня заключения договора",
            "Для осуществления достаточно однозначного заявления (например письмо на адрес импрессума или образец формы ниже) до истечения срока",
            "Последствия отказа: мы возвращаем все платежи без промедления, не позднее 14 дней с получения отказа, тем же средством оплаты, если прямо не согласовано иное; за возврат с вас платы нет",
            "Досрочное начало цифрового содержания / услуг (§ 356 Abs. 5 BGB): право отказа прекращается по договору о поставке цифрового содержания не на материальном носителе, если мы начали исполнение после того, как вы (1) прямо потребовали начать исполнение до истечения срока отказа и (2) подтвердили, что тем самым с началом исполнения утрачиваете право отказа. Оба элемента мы собираем при оплате как одно комбинированное активное подтверждение (чекбокс) и храним со штампом времени и меткой версии для договорного дела (включая метаданные Stripe, если Stripe используется). Без этого подтверждения мы не начинаем цифровое исполнение досрочно только из‑за заключения договора",
          ],
        },
        {
          heading: "10. Образец заявления об отказе",
          body: `Кому: ${op.operatorName}, ${op.addressLines.join(", ")}, почта: ${op.email}\n\nНастоящим я/мы отказываюсь/отказываемся от заключённого мной/нами договора об оказании следующей услуги: подписка Westara SaaS. Заказано / получено: ___. Имя потребителя(ей): ___. Адрес потребителя(ей): ___. Дата: ___. Подпись потребителя(ей) (только при сообщении на бумаге): ___.`,
        },
        {
          heading: "11. Права пользования и обязанности",
          body: "Вы получаете простое, непередаваемое право пользоваться Westara по назначению в рамках тарифа. Запрещено злоупотреблять сервисом, обходить защиту, вносить вредоносное ПО, запускать массовые автоматические запросы сверх предусмотренного использования или нарушать права третьих лиц. Вы отвечаете за правомерность импортированных данных и за соблюдение применимых финансовых и конфиденциальных норм в своей сфере ответственности.",
        },
        {
          heading: "12. Доступность",
          body: "Мы стремимся к высокой доступности, но не обещаем непрерывную работу и фиксированный SLA, если это отдельно не согласовано письменно. Обслуживание, непреодолимая сила и сбои инфраструктурных поставщиков могут привести к перерывам. На собственных установках ответственность за эксплуатацию лежит на вас.",
        },
        {
          heading: "13. Ответственность",
          body: "Мы несём неограниченную ответственность за умысел и грубую неосторожность, за вред жизни, здоровью, а также по закону о ответственности за продукцию. При лёгкой неосторожности отвечаем только за нарушение существенных договорных обязанностей (кардинальных обязанностей) и по размеру — в пределах предвидимого, типичного для договора ущерба. Ответственность за упущенную выгоду, косвенный ущерб и потерю данных исключается в пределах, допускаемых законом, если мы не причинили ущерб умышленно или по грубой неосторожности. Вы сами отвечаете за подходящие резервные копии (регулярный экспорт).",
        },
        {
          heading: "14. Экспорт данных и удаление при окончании договора",
          body: `У вас есть договорное право до и при прекращении аккаунта выгрузить персональные данные и хранящееся в приложении финансовое содержание в структурированном, общеупотребимом и машиночитаемом формате, если это технически предусмотрено в приложении или по запросу на ${op.email}.\n\nПосле удаления аккаунта мы удаляем или анонимизируем содержание и данные аккаунта в рабочие сроки (как правило в течение 30 дней), если нет законных обязанностей хранения (в особенности данные счетов, обычно 6–10 лет). Дополнительно действует политика конфиденциальности.`,
        },
        {
          heading: "15. Конфиденциальность",
          body: "Дополнительно действует наша политика конфиденциальности. Обработчики, международные передачи, cookie и права субъектов данных описаны там. Политика конфиденциальности является частью этих условий в части обработки в рамках договора.",
        },
        {
          heading: "16. Изменение условий",
          body: "Мы можем менять эти условия при веских причинах (например изменение закона, новые функции, требования безопасности). О существенных изменениях сообщаем подходящим способом (например почта или уведомление в приложении) с разумным запасом и указываем планируемую дату вступления в силу. Изменения цены или основной договорной услуги вступают в силу для потребителей только с их прямого согласия; молчание или дальнейшее использование не считаются согласием. Исключительно выгодные для вас изменения и редакционные уточнения без изменения содержания мы можем вводить с предварительным уведомлением. Иные невыгодные для вас изменения вступают в силу только с вашего прямого согласия. Если вы не согласитесь с изменением, мы можем расторгнуть договор в обычном порядке с уведомлением за один месяц до конца соответствующего расчётного периода; суммы, уплаченные вперёд за время после этого, мы возвращаем пропорционально.",
        },
        {
          heading: "17. Заключительные положения",
          body: `Действует право Федеративной Республики Германия с исключением Конвенции ООН о купле-продаже (CISG). Императивная защита потребителей вашего государства проживания сохраняется. Подсудность для коммерсантов — Франкфурт-на-Майне, если закон это допускает. Если отдельные пункты недействительны, остальной договор сохраняет силу. Юридически обязательной является немецкая редакция настоящих условий; редакции на других языках носят информационный характер.\n\nКонтакт: ${op.email}${phonePublic ? `\nТелефон: ${phonePublic}` : ""}`,
        },
      ],
      footnote: `Обновлено: ${op.policyVersion}. Сведения о поставщике — в импрессуме. Изменения в этой редакции: для действующих подписок действует цена, согласованная при заключении договора; повышение цены — только с вашего прямого согласия (п. 6). Изменение цены или основной услуги — только с вашего прямого согласия (п. 16). Также новое: цена основателя (п. 6 абз. 3); изменение функций только по уважительной причине, с правом бесплатно расторгнуть договор при более чем незначительном ухудшении (п. 2); иные невыгодные изменения — только с вашего прямого согласия, а если вы не согласитесь, расторжение с нашей стороны — только с уведомлением за один месяц (п. 16); обязательной является немецкая редакция (п. 17). Отмена платных карточных подписок — через кнопку «Расторгнуть договоры здесь» на нашем сайте или в аккаунте (п. 8). По истечении согласованного срока годовые подписки продолжаются на неопределённый срок и могут быть расторгнуты с уведомлением за один месяц; предоплата за время после окончания возвращается пропорционально (п. 8).`,
    };
  }
  if (bodyLocale === "de") {
    return {
      title: "Nutzungsbedingungen (AGB)",
      lead: "Diese Bedingungen regeln die Nutzung der Westara-Website und des SaaS-Produkts zwischen Ihnen und dem Anbieter.",
      lastUpdatedLabel: "Stand",
      sections: [
        {
          heading: "1. Anbieter und Geltungsbereich",
          body: `Anbieter ist die ${op.operatorName}, Inhaber ${joinPartnersWith(op.partners, "und")}, ${op.addressLines.join(", ")} (Marke: ${op.serviceName}; Rechtsform: ${op.legalForm}). Diese AGB gelten für die Nutzung der öffentlichen Website und des cloudbasierten SaaS-Angebots. Für Self-hosted / Sovereign-Installationen können gesonderte Lizenzbedingungen gelten; der Betreiber der Instanz ist dort für den Betrieb verantwortlich.`,
        },
        {
          heading: "2. Leistungsbeschreibung",
          body: "Westara bietet Software-Werkzeuge zur privaten Übersicht über Haushaltsbudget, Ausgaben und Anlagevermögen (u. a. Depot, Bargeld, Bitcoin, soweit freigeschaltet). Der genaue Funktionsumfang hängt vom gewählten Tarif ab und ist auf der Tarifseite sowie im Konto beschrieben. Wir können Funktionen aus triftigem Grund (z. B. Sicherheit, Rechtsänderung, technische Weiterentwicklung) ändern; Ihnen entstehen dadurch keine zusätzlichen Kosten, und wir informieren Sie klar und verständlich. Beeinträchtigt eine Änderung Ihren Zugang oder die Nutzbarkeit mehr als nur unerheblich, informieren wir Sie rechtzeitig vorab auf einem dauerhaften Datenträger; Sie können den Vertrag dann innerhalb von 30 Tagen nach Zugang der Information oder nach der Änderung (je nachdem, was später ist) unentgeltlich beenden.",
        },
        {
          heading: "3. Keine Finanz-, Anlage-, Steuer- oder Rechtsberatung",
          body: "Westara ist eine Software zur Organisation und Darstellung Ihrer Daten. Wir erbringen keine Anlageberatung, Finanzportfolioverwaltung, Steuerberatung oder Rechtsberatung. Kennzahlen, Charts, Alerts und KI-Ausgaben sind unverbindliche Hilfestellungen und ersetzen keine professionelle Beratung. Entscheidungen treffen Sie in eigener Verantwortung. Wiederholt: AI- und Produktausgaben sind keine Empfehlung zum Kauf, Verkauf oder Halten von Finanzinstrumenten oder Kryptowerten.",
        },
        {
          heading: "4. Bitcoin und Krypto — keine Verwahrung (non-custody)",
          body: "Soweit Bitcoin- oder Krypto-Funktionen freigeschaltet sind, dienen sie ausschließlich der Übersicht (z. B. watch-only über zpub oder manuelle Positionen). Wir verwahren keine privaten Schlüssel, Seed-Phrasen oder Kryptowerte und können Transaktionen nicht autorisieren, senden oder rückgängig machen. Sie bleiben allein verantwortlich für die Sicherheit Ihrer Wallets und Schlüssel.",
        },
        {
          heading: "5. Registrierung und Konto",
          body: "Für die App ist ein Nutzerkonto erforderlich. Sie sind verpflichtet, wahrheitsgemäße Angaben zu machen, Zugangsdaten geheim zu halten und uns unverzüglich über Missbrauch zu informieren. Die Registrierung kann im Early Access eingeschränkt oder einladungsbasiert sein. Sie sind für die Rechtmäßigkeit der von Ihnen importierten oder eingegebenen Daten verantwortlich (einschließlich Bank- und Brokerdaten).",
        },
        {
          heading: "6. Tarife, Preise und Zahlung",
          body: "Es stehen kostenlose und kostenpflichtige Tarife zur Verfügung. Die Preise für neue Verträge sind auf der Tarifseite ausgewiesen und sind Endpreise. Als Kleinunternehmer im Sinne von § 19 UStG berechnen wir keine Umsatzsteuer und weisen daher keine Umsatzsteuer aus.\n\nFür ein laufendes Abonnement gilt der bei Vertragsschluss vereinbarte Preis. Eine Preiserhöhung für Ihr laufendes Abonnement wird nur wirksam, wenn Sie ihr ausdrücklich zustimmen (z. B. durch Klick auf „Neuem Preis zustimmen“). Schweigen oder die weitere Nutzung gelten nicht als Zustimmung. Stimmen Sie nicht zu, läuft Ihr Abonnement zum bisherigen Preis weiter; wir können es dann nur ordentlich mit einer Frist von einem Monat zum Ende der jeweiligen Abrechnungsperiode kündigen. Preissenkungen geben wir an Sie weiter.\n\nGründerpreis. Für Abonnements der Tarife Solo oder Familie, die bis einschließlich 31.12.2026 abgeschlossen werden, gelten die bei Abschluss für diesen Tarif ausgewiesenen Preise (monatlich und jährlich) als Gründerpreis, solange das Abonnement ohne Unterbrechung besteht. Ein Wechsel zwischen monatlicher und jährlicher Abrechnung im selben Tarif lässt den Gründerpreis unberührt; es gilt dann der Gründerpreis der neuen Abrechnungsperiode. Mit einem Wechsel in einen anderen Tarif, mit dem Ende des Abonnements (auch durch Kündigung oder Wechsel in den kostenlosen Tarif) oder bei Übertragung entfällt der Gründerpreis; danach gelten die dann aktuellen Preise. Eine fehlgeschlagene Zahlung, die beglichen wird, bevor das Abonnement deswegen endet, gilt nicht als Unterbrechung. Änderungen der Mitglieder eines Familie-Abonnements berühren den Gründerpreis nicht.\n\nAbrechnung und Zahlung erfolgen über Stripe (Karte). Höherstufungen, Herabstufungen und Kündigungen verwalten Sie im Konto, soweit freigeschaltet.\n\nEin Wechsel zwischen kostenpflichtigen Tarifen (z. B. Solo und Familie) wird im Konto ausgelöst. Bei Kartenzahlung (Stripe) gelten die Funktionen des Zieltarifs mit der Bestätigung; ungenutzte Zeit des bisherigen Tarifs wird anteilig verrechnet: bei einer Höherstufung mit der restlichen Gebühr der laufenden Periode, bei einer Herabstufung als Guthaben auf der nächsten Rechnung. Eine Erstattung auf das ursprüngliche Zahlungsmittel (Karte) erfolgt beim Tarifwechsel nicht. Ein Wechsel auf Solo setzt voraus, dass die Haushaltsmitglieder die Solo-Grenze (eine Person) einhalten.\n\nDas gesetzliche Widerrufsrecht (Ziffer 9) bleibt unberührt und ist kein Anspruch auf anteilige Erstattung bei einem Tarifwechsel während der Vertragslaufzeit.",
        },
        {
          heading: "7. Testzeiträume",
          body: "Sofern ein kostenloser Testzeitraum (z. B. 34 Tage) angeboten wird, gelten die auf der Tarifseite genannten Bedingungen. Nach Ablauf des Tests kann der Zugang zu kostenpflichtigen Funktionen enden, sofern kein kostenpflichtiges Abonnement abgeschlossen wird. „Ohne Kreditkarte“ gilt nur, soweit ausdrücklich so beworben und technisch so umgesetzt.",
        },
        {
          heading: "8. Laufzeit, automatische Verlängerung und Kündigung",
          body: "Kostenlose Nutzung kann jederzeit durch Löschung des Kontos beendet werden. Kostenpflichtige monatliche Karten-Abonnements (Stripe) laufen für die gewählte Periode und verlängern sich automatisch um dieselbe Periode, soweit bei der Zahlung so vereinbart und gesetzlich zulässig, bis Sie kündigen. Jahresabonnements verlängern sich nach Ablauf der vereinbarten Laufzeit auf unbestimmte Zeit und sind dann jederzeit mit einer Frist von einem Monat kündbar; im Voraus gezahlte Entgelte für die Zeit nach Vertragsende erstatten wir anteilig.\n\nKündigung: Bei Kartenzahlung können Sie in der Regel jederzeit zum Ende der laufenden Periode über die Schaltfläche „Verträge hier kündigen“ auf unserer Website oder im Konto kündigen. Nach wirksamer Kündigung endet der kostenpflichtige Zugang mit Ablauf der bezahlten Periode; bis dahin bleiben die gebuchten Funktionen nutzbar, soweit nichts anderes vereinbart ist. Eine Kündigung zum Periodenende begründet keinen Anspruch auf anteilige Rückzahlung bereits gezahlter Entgelte, außer bei einem Jahresabonnement nach Ablauf der vereinbarten Laufzeit. Das Recht zur außerordentlichen Kündigung aus wichtigem Grund bleibt unberührt. Vor der Verlängerung weisen wir bei der Zahlung und in der Tarif-/Kontodarstellung auf die automatische Verlängerung hin, soweit anwendbar.",
        },
        {
          heading: "9. Widerrufsbelehrung für Verbraucher (Fernabsatz)",
          body: "Sind Sie Verbraucher mit Wohnsitz in der EU/dem EWR, steht Ihnen bei außerhalb von Geschäftsräumen geschlossenen Verträgen und bei Fernabsatzverträgen grundsätzlich ein Widerrufsrecht zu. Ein Tarifwechsel innerhalb eines laufenden Abonnements (z. B. Familie zu Solo) ist kein Widerruf und begründet keinen Anspruch auf Erstattung auf das Zahlungsmittel.",
          bullets: [
            "Widerrufsfrist: 14 Tage ab dem Tag des Vertragsschlusses",
            "Zur Ausübung genügt eine eindeutige Erklärung (z. B. E-Mail an die Impressums-Adresse oder das Muster-Widerrufsformular unten) vor Fristablauf",
            "Folgen des Widerrufs: Wir erstatten alle Zahlungen unverzüglich, spätestens binnen 14 Tagen ab Zugang des Widerrufs, mit demselben Zahlungsmittel, soweit nicht ausdrücklich anders vereinbart; für die Erstattung entstehen Ihnen keine Entgelte",
            "Vorzeitiger Beginn digitaler Inhalte / Dienste (§ 356 Abs. 5 BGB): Das Widerrufsrecht erlischt bei einem Vertrag über die Lieferung von nicht auf einem körperlichen Datenträger befindlichen digitalen Inhalten, wenn wir mit der Ausführung des Vertrags begonnen haben, nachdem Sie (1) ausdrücklich verlangt haben, dass wir vor Ablauf der Widerrufsfrist mit der Ausführung beginnen, und (2) Ihre Kenntnis davon bestätigt haben, dass Sie dadurch mit Beginn der Ausführung Ihr Widerrufsrecht verlieren. Beide Elemente holen wir im Zahlungsvorgang als eine kombinierte, aktiv zu setzende Bestätigung (Checkbox) ein und speichern sie mit Zeitstempel und Versionskennzeichen für die Vertragsakte (einschließlich Stripe-Metadaten, soweit Stripe genutzt wird). Ohne diese Bestätigung beginnen wir die digitale Leistungserbringung nicht vorzeitig allein aufgrund des Vertragsschlusses",
          ],
        },
        {
          heading: "10. Muster-Widerrufsformular",
          body: `An: ${op.operatorName}, ${op.addressLines.join(", ")}, E-Mail: ${op.email}\n\nHiermit widerrufe(n) ich/wir den von mir/uns abgeschlossenen Vertrag über die Erbringung der folgenden Dienstleistung: Westara SaaS-Abonnement. Bestellt am / erhalten am: ___. Name des/der Verbraucher(s): ___. Anschrift des/der Verbraucher(s): ___. Datum: ___. Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier): ___.`,
        },
        {
          heading: "11. Nutzungsrechte und Pflichten",
          body: "Sie erhalten ein einfaches, nicht übertragbares Recht, Westara im Rahmen des Tarifs bestimmungsgemäß zu nutzen. Es ist untersagt, den Dienst zu missbrauchen, Sicherheitsmechanismen zu umgehen, Schadsoftware einzubringen, automatisierte Massenabfragen jenseits der vorgesehenen Nutzung vorzunehmen oder Rechte Dritter zu verletzen. Sie sind für die Rechtmäßigkeit der von Ihnen importierten Daten und für die Einhaltung anwendbarer Finanz- und Datenschutzvorschriften in Ihrer Verantwortungssphäre verantwortlich.",
        },
        {
          heading: "12. Verfügbarkeit",
          body: "Wir bemühen uns um eine hohe Verfügbarkeit, schulden aber keine ununterbrochene Erreichbarkeit und kein festes SLA, sofern nicht gesondert schriftlich vereinbart. Wartung, höhere Gewalt und Störungen bei Infrastrukturanbietern können zu Unterbrechungen führen. Für Self-hosted-Installationen liegt die Betriebsverantwortung bei Ihnen.",
        },
        {
          heading: "13. Haftung",
          body: "Wir haften unbeschränkt bei Vorsatz und grober Fahrlässigkeit, bei Verletzung von Leben, Körper oder Gesundheit sowie nach dem Produkthaftungsgesetz. Bei leichter Fahrlässigkeit haften wir nur bei Verletzung wesentlicher Vertragspflichten (Kardinalpflichten) und der Höhe nach begrenzt auf den vorhersehbaren, vertragstypischen Schaden. Die Haftung für entgangenen Gewinn, mittelbare Schäden und Datenverluste ist — soweit gesetzlich zulässig — ausgeschlossen, es sei denn, wir haben den Schaden vorsätzlich oder grob fahrlässig verursacht. Sie sind für geeignete eigene Sicherungen (regelmäßige Exports) verantwortlich.",
        },
        {
          heading: "14. Datenexport und Löschung bei Vertragsende",
          body: `Sie haben das vertragliche Recht, vor und bei Beendigung des Kontos Ihre personenbezogenen und in der App gespeicherten finanziellen Inhaltsdaten in einem strukturierten, gängigen und maschinenlesbaren Format zu exportieren, soweit technisch in der App vorgesehen oder auf Anfrage an ${op.email}.\n\nNach Kontolöschung löschen oder anonymisieren wir Ihre Inhalts- und Kontodaten innerhalb betrieblicher Fristen (in der Regel innerhalb von 30 Tagen), soweit keine gesetzlichen Aufbewahrungspflichten (insbesondere Rechnungsdaten, typischerweise 6–10 Jahre) entgegenstehen. Ergänzend gilt die Datenschutzerklärung.`,
        },
        {
          heading: "15. Datenschutz",
          body: "Ergänzend gilt unsere Datenschutzerklärung. Auftragsverarbeitung, internationale Transfers, Cookies und Betroffenenrechte sind dort beschrieben. Die Datenschutzerklärung ist Bestandteil dieser Bedingungen, soweit sie die Verarbeitung im Rahmen des Vertrags betrifft.",
        },
        {
          heading: "16. Änderungen der AGB",
          body: "Wir können diese AGB anpassen, wenn triftige Gründe vorliegen (z. B. Gesetzesänderungen, neue Funktionen, Sicherheitsanforderungen). Über wesentliche Änderungen informieren wir in geeigneter Form (z. B. E-Mail oder In-App-Hinweis) mit angemessenem Vorlauf und nennen den geplanten Wirksamkeitszeitpunkt. Änderungen des Preises oder des Kerns der vertraglichen Leistung werden für Verbraucher nur mit ausdrücklicher Zustimmung wirksam; Schweigen oder weitere Nutzung gelten nicht als Zustimmung. Rein vorteilhafte Anpassungen und redaktionelle Klarstellungen ohne inhaltliche Änderung können wir mit Vorankündigung umsetzen. Andere für Sie nachteilige Änderungen werden nur mit Ihrer ausdrücklichen Zustimmung wirksam. Stimmen Sie einer Änderung nicht zu, können wir den Vertrag ordentlich mit einer Frist von einem Monat zum Ende der jeweiligen Abrechnungsperiode kündigen; im Voraus gezahlte Entgelte für die Zeit danach erstatten wir anteilig.",
        },
        {
          heading: "17. Schlussbestimmungen",
          body: `Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des UN-Kaufrechts (CISG). Zwingende Verbraucherschutzvorschriften Ihres Wohnsitzstaates bleiben unberührt. Gerichtsstand für Kaufleute ist Frankfurt am Main, soweit gesetzlich zulässig. Sollten einzelne Klauseln unwirksam sein, bleibt der übrige Vertrag wirksam. Rechtlich verbindlich ist die deutsche Fassung dieser AGB; Fassungen in anderen Sprachen dienen der Information.\n\nKontakt: ${op.email}${phonePublic ? `\nTelefon: ${phonePublic}` : ""}`,
        },
      ],
      footnote: `Stand: ${op.policyVersion}. Anbieterangaben im Impressum. Änderungen in dieser Fassung: Für laufende Abonnements gilt der bei Vertragsschluss vereinbarte Preis; Preiserhöhungen werden nur mit Ihrer ausdrücklichen Zustimmung wirksam (Ziffer 6). Änderungen des Preises oder des Leistungskerns erfordern Ihre ausdrückliche Zustimmung (Ziffer 16). Außerdem neu: Gründerpreis (Ziffer 6 Abs. 3); Funktionsänderungen nur aus triftigem Grund, mit kostenlosem Kündigungsrecht bei mehr als unerheblicher Beeinträchtigung (Ziffer 2); andere nachteilige Änderungen nur mit Ihrer ausdrücklichen Zustimmung und, wenn Sie nicht zustimmen, eine Kündigung durch uns nur mit einer Frist von einem Monat (Ziffer 16); verbindlich ist die deutsche Fassung (Ziffer 17). Die Kündigung kostenpflichtiger Karten-Abonnements erfolgt über die Schaltfläche „Verträge hier kündigen“ auf unserer Website oder im Konto (Ziffer 8). Jahresabonnements verlängern sich nach Ablauf der vereinbarten Laufzeit auf unbestimmte Zeit und sind dann mit einer Frist von einem Monat kündbar; im Voraus gezahlte Entgelte für die Zeit danach erstatten wir anteilig (Ziffer 8).`,
    };
  }

  const enTerms: MarketingLegalDoc = {
    title: "Terms of use",
    lead: "These terms govern use of the Westara website and SaaS product between you and the provider.",
    lastUpdatedLabel: "Last updated",
    sections: [
      {
        heading: "1. Provider and scope",
        body: `The provider is ${op.operatorName}, Inhaber ${joinPartnersWith(op.partners, "und")}, ${op.addressLines.join(", ")} (brand: ${op.serviceName}; legal form: ${op.legalForm}). These terms apply to the public website and cloud SaaS offering. Self-hosted / Sovereign installs may be subject to separate licence terms; the instance operator is responsible for operations there.`,
      },
      {
        heading: "2. Service description",
        body: "Westara provides software tools for a private overview of household budget, spending, and investment assets (e.g. brokerage, cash, Bitcoin where enabled). Features depend on the selected plan as described on the plans page and in-account. We may change features for a valid reason (e.g. security, a change in the law, technical development); this causes you no additional cost, and we inform you clearly and comprehensibly. If a change impairs your access or the usability more than insignificantly, we inform you in good time in advance on a durable medium; you may then end the contract free of charge within 30 days of receiving the information or of the change, whichever is later.",
      },
      {
        heading: "3. No financial, investment, tax, or legal advice",
        body: "Westara is software for organising and displaying your data. We do not provide investment advice, portfolio management, tax advice, or legal advice. Metrics, charts, alerts, and AI outputs are non-binding assistance and do not replace professional advice. Decisions remain yours. Again: AI and product outputs are not a recommendation to buy, sell, or hold financial instruments or crypto-assets.",
      },
      {
        heading: "4. Bitcoin and crypto — non-custody",
        body: "Where Bitcoin or crypto features are enabled, they are for overview only (e.g. watch-only via zpub or manual balances). We do not custody private keys, seed phrases, or crypto-assets and cannot authorise, send, or reverse on-chain transactions. You alone are responsible for the security of your wallets and keys.",
      },
      {
        heading: "5. Registration and account",
        body: "An account is required for the app. You must provide accurate information, keep credentials confidential, and notify us of misuse. Registration may be limited or invite-only during early access. You are responsible for the lawfulness of data you import or enter (including bank and broker data).",
      },
      {
        heading: "6. Plans, prices, and payment",
        body: "Free and paid plans are available. Prices for new contracts are shown on the plans page and are final prices. As a small business under Section 19 of the German VAT Act (UStG), we do not charge or show VAT.\n\nThe price agreed when you booked applies to a running subscription. A price increase for your running subscription takes effect only if you expressly agree to it (e.g. by clicking \"Agree to new price\"). Silence or continued use is not consent. If you don't agree, your subscription continues at the old price; we may then only end it with one month's notice to the end of a billing period. We pass price reductions on to you.\n\nFounder price. For Solo or Family subscriptions booked up to and including 31 Dec 2026, the prices shown for that plan at booking (monthly and yearly) apply as the founder price for as long as the subscription continues without a break. Switching between monthly and yearly billing within the same plan keeps the founder price; the founder price of the new billing period then applies. Switching to another plan, the end of the subscription (including by cancellation or moving to the free plan) or a transfer ends the founder price; the then-current prices apply after that. A failed payment settled before the subscription ends because of it is not a break. Changes to the members of a Family subscription do not affect the founder price.\n\nBilling runs through Stripe (card). Upgrades, downgrades, and cancellations are managed in-account where enabled.\n\nPaid plan changes (e.g. Solo and Family) start in-account. On card billing (Stripe), features of the target plan apply when you confirm; unused time on the previous plan is prorated: on an upgrade, against the remaining charge for the current period; on a downgrade, as credit on the next invoice. A plan change does not refund the original payment method (card). Switching to Solo requires the household to meet the Solo seat limit (one person).\n\nThe statutory right of withdrawal (section 9) remains unaffected and is not a right to a mid-cycle pro-rata refund for switching plans.",
      },
      {
        heading: "7. Trials",
        body: "Where a free trial (e.g. 34 days) is offered, the plans page conditions apply. After the trial, paid features may end unless a paid subscription starts. “No credit card” applies only where expressly advertised and implemented.",
      },
      {
        heading: "8. Term, automatic renewal, and cancellation",
        body: "Free use may end anytime by deleting the account. Paid monthly card subscriptions (Stripe) run for the selected period and renew automatically for the same period as agreed at checkout and permitted by law until you cancel. After the agreed term, yearly subscriptions continue for an indefinite period and may then be cancelled at any time with one month's notice; we refund prepaid fees for the time after the contract ends on a pro-rata basis.\n\nCancellation: on card billing you can usually cancel anytime effective at the end of the current period using the “Cancel contracts here” button on our website or in your account. After effective cancellation, paid access ends when the paid period expires; until then booked features remain available unless otherwise agreed. Cancelling at period end does not entitle you to a pro-rata refund of prepaid fees, except for a yearly subscription after its agreed term. Extraordinary termination for cause remains unaffected. Checkout and plan/account displays will state automatic renewal where applicable.",
      },
      {
        heading: "9. Right of withdrawal (EU/EEA consumers)",
        body: "If you are a consumer in the EU/EEA, you generally have a right of withdrawal for distance contracts and off-premises contracts. Changing plan during a subscription (e.g. Family to Solo) is not a withdrawal and does not entitle you to a refund to the original payment method.",
        bullets: [
          "Withdrawal period: 14 days from the day the contract is concluded",
          "Exercise by clear statement (e.g. email to the imprint address or the model form below) before the deadline",
          "Effects of withdrawal: we reimburse all payments without undue delay and at the latest within 14 days of receiving the withdrawal, using the same means of payment unless expressly agreed otherwise; reimbursement is free of charge for you",
          "Early performance of digital content / services (§ 356(5) BGB): the right of withdrawal expires for a contract for the supply of digital content not supplied on a tangible medium if we have begun performance after you (1) have expressly requested that we begin performance before the withdrawal period ends, and (2) have acknowledged that you thereby lose your right of withdrawal once performance has begun. We collect both elements in product checkout as one combined affirmative control (checkbox) and store them with a timestamp and version marker for the contract file (including Stripe metadata where Stripe is used). Without that confirmation we do not begin digital performance early solely because the contract was concluded",
        ],
      },
      {
        heading: "10. Model withdrawal form",
        body: `To: ${op.operatorName}, ${op.addressLines.join(", ")}, email: ${op.email}\n\nI/We hereby withdraw from the contract concluded by me/us for the following service: Westara SaaS subscription. Ordered on / received on: ___. Name of consumer(s): ___. Address of consumer(s): ___. Date: ___. Signature of consumer(s) (only if notified on paper): ___.`,
      },
      {
        heading: "11. Acceptable use",
        body: "You receive a simple, non-transferable right to use Westara as intended under your plan. You must not abuse the service, bypass security, introduce malware, run automated bulk queries beyond intended use, or infringe third-party rights. You are responsible for the lawfulness of data you import and for compliance with applicable finance and privacy rules in your sphere of responsibility.",
      },
      {
        heading: "12. Availability",
        body: "We aim for high availability but do not guarantee uninterrupted access or a fixed SLA unless separately agreed in writing. Maintenance, force majeure, and infrastructure provider outages may cause interruptions. For self-hosted installs, operations are your responsibility.",
      },
      {
        heading: "13. Liability",
        body: "We are liable without limitation for intent and gross negligence, injury to life, body, or health, and under the Product Liability Act. For slight negligence we are liable only for breach of essential contractual duties (cardinal duties), limited to foreseeable, typical damage. Liability for lost profits, indirect damages, and data loss is excluded to the extent permitted by law, except where caused intentionally or by gross negligence. You should keep your own regular exports/backups.",
      },
      {
        heading: "14. Data export and deletion on termination",
        body: `You have a contractual right, before and upon account termination, to export your personal data and in-app financial content data in a structured, commonly used, machine-readable format where technically available in the app or on request to ${op.email}.\n\nAfter account deletion we delete or anonymise your content and account data within operational windows (typically within 30 days), unless legal retention applies (in particular invoice data, typically 6–10 years). The privacy policy applies in addition.`,
      },
      {
        heading: "15. Privacy",
        body: "Our privacy policy applies in addition. Processors, international transfers, cookies, and data-subject rights are described there. The privacy policy forms part of these terms insofar as it concerns processing under the contract.",
      },
      {
        heading: "16. Changes to these terms",
        body: "We may update these terms for valid reasons (e.g. legal changes, new features, security requirements). We will inform you of material changes in an appropriate way (e.g. email or in-app notice) with reasonable advance notice and state the planned effective date. Changes to the price or to the core of the service take effect for consumers only with their express consent; silence or continued use is not consent. Purely beneficial changes and editorial clarifications without change in substance may take effect after prior notice. Any other change that is adverse to you takes effect only with your express consent. If you don't agree to a change, we may end the contract with one month's notice to the end of a billing period; we refund prepaid fees for the time after that pro rata.",
      },
      {
        heading: "17. Final provisions",
        body: `The laws of the Federal Republic of Germany apply, excluding the UN CISG. Mandatory consumer protections of your country of residence remain unaffected. Venue for merchants is Frankfurt am Main where permitted. If any clause is invalid, the remainder stays in force. The German version of these terms is legally binding; other language versions are for information.\n\nContact: ${op.email}${phonePublic ? `\nPhone: ${phonePublic}` : ""}`,
      },
    ],
    footnote: `Last updated: ${op.policyVersion}. Provider details in the imprint. Changes in this version: the price agreed when you booked applies to a running subscription; price increases take effect only with your express consent (section 6). Changes to the price or core service require your express consent (section 16). Also new: the founder price (section 6(3)); feature changes only for a valid reason, with a free termination right if a change impairs you more than insignificantly (section 2); other adverse changes only with your express consent and, if you don't agree, termination by us only with one month's notice (section 16); the German version is binding (section 17). Paid card subscriptions are cancelled using the “Cancel contracts here” button on our website or in your account (section 8). After the agreed term, yearly subscriptions continue for an indefinite period and can be cancelled with one month's notice; prepaid fees for the time after the end are refunded pro rata (section 8).`,
  };
  return enTerms;
}

const MCP_PRIVACY_DE: MarketingLegalSection = {
  heading: "MCP-Schnittstelle für eigene KI-Tools",
  body: "Auf Ihre Anfrage geben wir einem von Ihnen gewählten KI-Tool lesenden Zugriff auf Daten Ihres Haushalts.",
  bullets: [
    "Zweck: Auf Ihren Wunsch erteilen wir Ihrem gewählten KI-Tool einen lesenden Zugriff.",
    "Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO für die Vertragserfüllung auf Ihre Weisung. Für gemeinsame Daten mitberechtigter Personen: Art. 6 Abs. 1 lit. f DSGVO (gemeinsames Budget).",
    "Besondere Kategorien (Art. 9 DSGVO): Standardmäßig werden Buchungen, die auf besondere Kategorien schließen lassen können (u. a. Gesundheit, Religion, Gewerkschaft, Partei, Sexualleben), in der MCP-Ausgabe ausgeblendet und in keiner Summe mitgezählt. Nach einer gesonderten, widerruflichen Einwilligung (Art. 9 Abs. 2 lit. a DSGVO) in der App können wir solche Daten für die von Ihnen freigegebenen KI-Clients übermitteln. Die Einwilligung gilt in Version 1 nur für Ihre eigenen Konten; gemeinsame Konten bleiben ausgeblendet, bis eine eigene Einwilligung der mitberechtigten Personen vorliegt. Die Einwilligung ist nicht Teil der bloßen MCP-Aktivierung.",
    "Datenkategorien: je nach von Ihnen freigegebenen Bereichen — Konten mit gekürzter IBAN, Buchungen, Kategorien, Budgets und Summen; Portemonnaie / Bargeld (Salden, Währung, letzte Aktivität); Finanzwerte (Positionen und Werte in Heimatwährung, wie in der App sichtbar); Sachwerte (Name, Kategorie, Wert, Besitz), sofern Sie Sachwerte in der App nutzen. Freitextnotizen und Belege gehören in dieser Fassung nicht dazu. Partner-private Konten werden nicht übermittelt.",
    "Empfänger: der von Ihnen gewählte KI-Anbieter als eigenständiger Empfänger und nicht als unser Auftragsverarbeiter.",
    "Drittländer: je nach Anbieter möglich. Westara übermittelt nicht selbst in das Drittland; die Übermittlung nehmen Sie vor oder sie erfolgt auf Ihre Weisung an Ihren Anbieter. Garantien sind Sache des Anbieters.",
    "Token: wir speichern nur einen Hash. Die Gültigkeit beträgt höchstens 90 Tage; Sie können den Token in der App widerrufen.",
    "Protokoll der verbundenen Nutzung: Zeitpunkt, Umfang und Token-Kennung, ohne IP-Adresse; Aufbewahrung 12 Monate.",
    "Schutz vor Missbrauch und Überlastung unangemeldeter Anfragen an die MCP-Schnittstelle (`/api/mcp`): Wir speichern dazu einen Hash der IP-Adresse sowie den Zeitstempel in unserem Prüfprotokoll (`audit_log`). Es handelt sich um pseudonyme personenbezogene Daten, nicht um anonyme Daten (Art. 4 Nr. 1 und Nr. 5 DSGVO). Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Sicherheit und der Funktionsfähigkeit des Dienstes). § 25 TDDDG ist hier nicht einschlägig, weil in Ihrer Endeinrichtung nichts gespeichert und nicht auf dort gespeicherte Informationen zugegriffen wird. Speicherdauer: 7 Tage, danach automatische Löschung. Sie können dieser Verarbeitung aus Gründen, die sich aus Ihrer besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO), etwa per E-Mail an legal@westara.io.",
    "Rechte: Art. 15 ff. DSGVO. Der Zugriff endet, wenn Sie den Token widerrufen.",
  ],
};

const MCP_PRIVACY_EN: MarketingLegalSection = {
  heading: "MCP interface for your own AI tools",
  body: "On your request we give an AI tool you choose read access to data in your household.",
  bullets: [
    "Purpose: on your request, give your chosen AI tool read access.",
    "Legal basis: Art. 6(1)(b) GDPR for performance of the contract, on your instruction. For joint data of co-members: Art. 6(1)(f) GDPR (joint budget).",
    "Special categories (Art. 9 GDPR): By default, bookings that may reveal special categories (including health, religion, trade-union membership, political party, sex life) are hidden in MCP output and excluded from every total. After a separate, revocable consent (Art. 9(2)(a) GDPR) in the app, we may transmit such data to the AI clients you grant. In version 1 the consent covers your own accounts only; joint accounts stay hidden until each co-account holder gives their own consent. This consent is not part of merely enabling MCP.",
    "Data categories: depending on the areas you grant — accounts with shortened IBAN, bookings, categories, budgets and totals; Portemonnaie / cash (balances, currency, last activity); investments (positions and home-currency values as shown in the app); illiquid assets / Sachwerte (name, category, value, ownership) if you use Sachwerte in the app. Free-text notes and receipts are not included in this version. Other members' private accounts are not transmitted.",
    "Recipient: the AI provider you choose, as an independent recipient and not our processor.",
    "Third countries: possible depending on the provider. Westara does not transfer to the third country itself; the transfer is made by you or on your instruction to your provider. Safeguards are the provider's matter.",
    "Token: we store only a hash. Expiry is at most 90 days, and you can revoke it in the app.",
    "Audit log of connected use: time, scope and token id, with no IP address; retention 12 months.",
    "Abuse and overload protection for unauthenticated requests to the MCP interface (`/api/mcp`): we store a hash of the IP address and a timestamp in our audit log (`audit_log`). This is pseudonymous personal data, not anonymous data (Art. 4(1) and (5) GDPR). The legal basis is Art. 6(1)(f) GDPR (legitimate interest in the security and availability of the service). Section 25 TDDDG does not apply: nothing is stored on your terminal equipment, and we do not access information already stored there. Storage period: 7 days, then automatic deletion. You may object to this processing on grounds relating to your particular situation at any time (Art. 21 GDPR), for example by email to legal@westara.io.",
    "Rights: Art. 15 et seq. GDPR. Access ends when you revoke the token.",
  ],
};

const MCP_TERMS_DE: MarketingLegalSection = {
  heading: "MCP-Schnittstelle",
  body: "(1) Die MCP-Schnittstelle ist eine optionale, unentgeltliche Zusatzfunktion mit ausschließlich lesendem Zugriff; wir können sie mit angemessener Vorankündigung einstellen.\n(2) Ihren Zugangstoken müssen Sie geheim halten; bei Verdacht auf Missbrauch widerrufen Sie ihn umgehend in der App.\n(3) Für Inhalte, Antworten und die Datenverarbeitung des von Ihnen gewählten KI-Tools ist allein dessen Anbieter verantwortlich; wir haften dafür nicht. Unsere Haftung nach Ziffer 13 (Vorsatz, grobe Fahrlässigkeit, Kardinalpflichten, Leben/Körper/Gesundheit) bleibt unberührt.\n(4) Umfang: eigene und gemeinsame Daten des Haushalts, keine privaten Daten anderer Mitglieder. Widerruf jederzeit in der App.\n(5) Buchungen mit Bezug zu besonderen Kategorien im Sinne von Art. 9 DSGVO werden über die MCP-Schnittstelle standardmäßig ausgeblendet und nicht in Summen einbezogen. Eine Übermittlung solcher Daten an von Ihnen freigegebene KI-Clients erfolgt nur nach gesonderter Einwilligung in der App und — in der aktuellen Fassung — nur für Ihre eigenen Konten; gemeinsame Konten bleiben ausgeblendet. Den Widerruf erklären Sie jederzeit in der App; danach gilt wieder die Maskierung.",
};

const MCP_TERMS_EN: MarketingLegalSection = {
  heading: "MCP interface",
  body: "(1) The MCP interface is an optional, free extra feature with read-only access; we may discontinue it with reasonable notice.\n(2) You must keep your access token secret; if you suspect misuse, revoke it in the app at once.\n(3) The provider of the AI tool you choose is solely responsible for that tool's content, answers, and data processing; we are not liable for them. Our liability under section 13 (intent, gross negligence, cardinal duties, life, body, and health) remains unaffected.\n(4) Scope: your own and the household's joint data, not another member's private data. You may revoke anytime in the app.\n(5) Bookings relating to special categories under Art. 9 GDPR are hidden by default on the MCP interface and excluded from totals. Transmission of such data to AI clients you grant happens only after separate in-app consent and — in the current version — only for your own accounts; joint accounts stay hidden. You may revoke anytime in the app; masking then applies again.",
};

function mcpConnectorLegalSection(
  kind: "privacy" | "terms",
  locale: string,
): MarketingLegalSection {
  const de = locale === "de";
  if (kind === "privacy") return de ? MCP_PRIVACY_DE : MCP_PRIVACY_EN;
  return de ? MCP_TERMS_DE : MCP_TERMS_EN;
}

/** DE copy for `de`. EN copy for every other locale. Abs. (1)–(4) stay as landed. */
function appendMcpConnectorSection(
  doc: MarketingLegalDoc,
  kind: "privacy" | "terms",
  locale: string,
): MarketingLegalDoc {
  const section = mcpConnectorLegalSection(kind, locale);
  if (doc.sections.some((item) => item.heading === section.heading)) {
    return doc;
  }
  return { ...doc, sections: [...doc.sections, section] };
}

export function marketingTermsCopy(
  locale: MarketingLocale,
  op: MarketingLegalOperator = DEFAULT_MARKETING_LEGAL_OPERATOR,
): MarketingLegalDoc {
  return appendMcpConnectorSection(
    marketingTermsCopyBody(locale, op),
    "terms",
    locale,
  );
}
