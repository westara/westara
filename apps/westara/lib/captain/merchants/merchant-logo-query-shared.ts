/**
 * Turn a booking line into a merchant Logo.dev Transaction may see.
 * People, IBANs, amounts, and an unmarked two- or three-word name stay
 * off the wire. A foreign country code is kept when the line names one.
 */

import {
  BANK_BOOKING_MEMO_SEPARATOR,
  extractBookingHeadline,
  isGenericBookingType,
  isPaymentRailName,
  parseBankBookingPayee,
  shopFromRailStarName,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  type MerchantLogoPhrase,
  merchantLogoPhraseDomain,
  normalizeMerchantLabel,
  stripMerchantLogoRailPhrases,
} from "@/lib/captain/merchants/merchant-logo-shared";
import { redactIbanLikeTokens } from "@/lib/observability/pii-redact-shared";

/** Registrable hosts that show up in a card line, including a foreign ccTLD. */
const DOMAIN_IN_TEXT =
  /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|eu|io|app|dev|shop|info|biz|tech|bike|bank|co|uk|de|at|ch|fr|it|es|nl|be|lu|pl|pt|ie|se|no|dk|fi|gr|cz|hu|jp|cn|au|ca|mx|br|th|sg|hk|tw|kr|us|ae|tr|hr|si|sk|ro|bg|me|rs|ba|al|is|li|mt|cy|za|nz|in)\b/i;

/** Legal form only. It proves a company, and it is not part of the brand. */
const LEGAL_FORMS = new Set([
  "gmbh",
  "ag",
  "kg",
  "ohg",
  "ug",
  "se",
  "inc",
  "llc",
  "ltd",
  "plc",
  "corp",
  "eg",
  "ev",
  "bv",
  "nv",
  "sarl",
]);

const COMPANY_MARKERS = new Set([
  ...LEGAL_FORMS,
  "versicherung",
  "versicherungen",
  "tankstelle",
  "stadtwerke",
  "apotheke",
  "hotel",
  "markt",
  "filiale",
  "filial",
  "energie",
  "group",
  "holding",
]);

const GENERIC = new Set([
  "steuer",
  "lastschrift",
  "gutschrift",
  "dauerauftrag",
  "uberweisung",
  "miete",
  "gehalt",
  "lohn",
  "rente",
  "co2",
]);

const GIVEN_NAMES = new Set([
  "alexandra",
  "alexander",
  "andreas",
  "andrew",
  "anna",
  "andrea",
  "angelika",
  "ben",
  "bernd",
  "birgit",
  "brigitte",
  "christian",
  "christina",
  "daniel",
  "david",
  "dieter",
  "elias",
  "emma",
  "felix",
  "finn",
  "frank",
  "gabriele",
  "gunter",
  "guenter",
  "hans",
  "hannah",
  "heike",
  "heinrich",
  "helmut",
  "horst",
  "james",
  "jan",
  "jennifer",
  "john",
  "jonas",
  "julia",
  "julian",
  "juergen",
  "jurgen",
  "katharina",
  "kathrin",
  "klaus",
  "laura",
  "lea",
  "lena",
  "lisa",
  "lucas",
  "lukas",
  "manuela",
  "maria",
  "mark",
  "markus",
  "martin",
  "mary",
  "max",
  "mia",
  "michael",
  "michelle",
  "monika",
  "nicole",
  "nina",
  "noah",
  "paul",
  "peter",
  "petra",
  "ralf",
  "ralph",
  "renate",
  "robert",
  "sabine",
  "sabrina",
  "sandra",
  "sarah",
  "sofia",
  "sophia",
  "stefan",
  "stephan",
  "susanne",
  "thomas",
  "tim",
  "tom",
  "ursula",
  "uta",
  "uwe",
  "wolfgang",
]);

const SURNAMES = new Set([
  "bauer",
  "becker",
  "fischer",
  "hartmann",
  "hoffman",
  "hoffmann",
  "hofmann",
  "klein",
  "koch",
  "krause",
  "krueger",
  "kruger",
  "lehmann",
  "maier",
  "meier",
  "meyer",
  "muller",
  "mueller",
  "neumann",
  "richter",
  "schaefer",
  "schafer",
  "schmid",
  "schmidt",
  "schmitz",
  "schneider",
  "schroder",
  "schroeder",
  "schulz",
  "schultz",
  "schwarz",
  "wagner",
  "weber",
  "werner",
  "wolf",
  "zimmermann",
]);

/** Hostname Logo.dev may be asked for. Not the vendor's own host. */
export function isMerchantLogoHostname(value: string): boolean {
  if (!/^[a-z0-9.-]+$/.test(value)) return false;
  if (value.length > 253 || !value.includes(".")) return false;
  if (value.startsWith(".") || value.endsWith(".") || value.includes("..")) {
    return false;
  }
  const labels = value.split(".");
  if (
    labels.some(
      (label) =>
        label.length === 0 ||
        label.length > 63 ||
        label.startsWith("-") ||
        label.endsWith("-"),
    )
  ) {
    return false;
  }
  const tld = labels.at(-1) ?? "";
  if (!/^[a-z]{2,24}$/.test(tld)) return false;
  if (value === "logo.dev" || value.endsWith(".logo.dev")) return false;
  if (value === "localhost") return false;
  return true;
}

export function canonicalMerchantDomain(value: string): string | null {
  const host = value.trim().toLowerCase().replace(/\.$/, "");
  const bare = host.startsWith("www.") ? host.slice(4) : host;
  return isMerchantLogoHostname(bare) ? bare : null;
}

function isPersonalName(words: string[]): boolean {
  if (words.length === 1) {
    const only = words[0] ?? "";
    return GIVEN_NAMES.has(only) || SURNAMES.has(only);
  }
  if (words.length > 3) return false;
  if (GIVEN_NAMES.has(words[0] ?? "")) return true;
  return words.every((word) => GIVEN_NAMES.has(word) || SURNAMES.has(word));
}

const ISO_COUNTRIES = new Set(
  "ad ae af ag al am ar at au az ba be bg bh br ca ch cl cn co cr cy cz de dk do dz ec ee eg es et fi fj fr gb ge gh gr gt hk hn hr hu id ie il in is it jm jo jp ke kh kr kw kz la lb li lk lt lu lv ly ma mc md me mk mt mx my mz ng nl no np nz om pa pe ph pk pl pt qa ro rs ru rw sa se sg si sk sm sn sv th tn tr tw tz ua ug us uy uz va vn za zm zw".split(
    " ",
  ),
);

/** ISO currency codes that follow a foreign card city. Not a merchant token. */
const CURRENCY_CODES = new Set(
  "eur usd gbp chf jpy cad aud sek nok dkk pln czk huf try thb sgd hkd nzd mxn brl inr cny krw zar aed ron bgn hrk isk rsd".split(
    " ",
  ),
);

/**
 * Words that sit in the middle of a name (`Cafe de Paris`).
 * They are not a country hint there. A trailing `DE` still is.
 */
const COUNTRY_PARTICLE = new Set([
  "al",
  "da",
  "de",
  "di",
  "el",
  "la",
  "le",
  "van",
  "von",
]);

/** Two-letter legal forms that are also ISO codes. Never a trailing country. */
const COUNTRY_LEGAL = new Set(["ag", "co", "sa", "se"]);

/**
 * Receipt words that are not the shop. Dropped before the name is stored,
 * so "norma sagt danke" and "norma fil" become one row.
 */
const RECEIPT_NOISE = new Set([
  "dank",
  "danke",
  "elv",
  "fil",
  "filial",
  "filiale",
  "sagt",
]);

const LINE_NOISE = new Set([
  "ausland",
  "auslandsum",
  "auslandsums",
  "girocard",
  "gutschrift",
  "hauptkarte",
  "kartenzahlung",
  "kartenumsatz",
  "kurs",
  "lastschrift",
  "maestro",
  "mastercard",
  "umsatz",
  "visa",
]);

/** Body cap for POST /api/merchant-logos/resolve. */
const MERCHANT_LOGO_RESOLVE_MAX = 240;

export type MerchantLogoTransactionQuery = {
  /** ISO 3166-1 alpha-2 hint. Null when the line does not name a country. */
  country: string | null;
} & ({ kind: "domain"; domain: string } | { kind: "text"; descriptor: string });

function isoCountry(token: string): string | null {
  if (token === "uk") return "GB";
  if (!ISO_COUNTRIES.has(token)) return null;
  return token.toUpperCase();
}

/** A country code the resolver may send. Unknown codes and particles are dropped. */
export function merchantLogoCountryCode(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  return isoCountry(value.trim().toLowerCase());
}

function countryFromTokens(tokens: readonly string[]): string | null {
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? "";
    const code = isoCountry(token);
    if (!code) continue;
    const next = tokens[i + 1] ?? "";
    const after = tokens[i + 2] ?? "";
    // "Cafe de Paris" is a particle. "DE FRANKFURT EUR" is the country.
    if (
      COUNTRY_PARTICLE.has(token) &&
      !CURRENCY_CODES.has(next) &&
      !(CURRENCY_CODES.has(after) && /^[a-z]{3,}$/.test(next))
    ) {
      continue;
    }
    // "Hotel in Berlin" is a preposition. India still counts before a
    // currency or a domain, and as the trailing country code.
    if (token === "in" && !CURRENCY_CODES.has(next) && !next.includes(".")) {
      continue;
    }
    if (next.includes(".") && canonicalMerchantDomain(next)) return code;
    if (CURRENCY_CODES.has(next)) return code;
    if (CURRENCY_CODES.has(after) && /^[a-z]{3,}$/.test(next)) return code;
  }
  for (let i = 1; i < tokens.length - 1; i++) {
    const token = tokens[i] ?? "";
    if (COUNTRY_PARTICLE.has(token) || COUNTRY_LEGAL.has(token)) continue;
    if (token === "in") continue;
    const code = isoCountry(token);
    const next = tokens[i + 1] ?? "";
    if (!code || CURRENCY_CODES.has(next) || !/^[a-z]{3,}$/.test(next)) {
      continue;
    }
    return code;
  }
  const last = tokens.at(-1) ?? "";
  if (COUNTRY_PARTICLE.has(last) || COUNTRY_LEGAL.has(last)) return null;
  return isoCountry(last);
}

/** A customer or contract number, not a shop. Drop the whole token. */
const REFERENCE_STEMS = new Set([
  "beleg",
  "kdnr",
  "kundennummer",
  "kundennr",
  "referenz",
  "vertrag",
  "vertragsnr",
]);

/**
 * A long reference must not leave the server. A shop glued in front of it
 * stays: `BOLT.EUR2610131306` is Bolt. `KDNR4711234` is only a reference.
 */
function stripGluedReference(token: string): string {
  const run = /\d(?:\D*\d){4,}/.exec(token);
  if (!run || run.index === undefined) return token;
  if (run.index === 0) return "";
  const prefix = token.slice(0, run.index).replace(/[^\p{L}.]+$/u, "");
  const stem = prefix.replace(/[^\p{L}]/gu, "").toLowerCase();
  if (!prefix || REFERENCE_STEMS.has(stem)) return "";
  return prefix;
}

/**
 * `BOLT.EUR EE Tallinn` is the shop plus the card place.
 * A city of one word after a dotted shop is not part of the name.
 */
function stripDottedShopPlace(flat: string): string {
  return flat.replace(
    /(\p{L}[\p{L}.]*\.\p{L}[\p{L}.]*)\s+([A-Za-z]{2})\s+(\p{L}{3,})(?:\s+[A-Za-z]{3})?\s*$/u,
    (full, shop: string, code: string) =>
      isoCountry(code.toLowerCase()) ? shop : full,
  );
}

function scrubBookingLine(raw: string): string {
  // An email, a phone number, or a reference with five or more digits
  // (customer, contract, card) never leaves the server.
  const redacted = redactIbanLikeTokens(raw)
    .replace(/\[account\]/gi, " ")
    .replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, " ")
    .replace(/(?:\+|\b00)\d[\d ()/-]{6,}\d/g, " ")
    .replace(/\S+/g, stripGluedReference);
  const flat = redacted.replace(/\s+/g, " ").trim();
  const scheme = flat.search(/\/\//);
  const head = scheme >= 2 ? flat.slice(0, scheme) : flat;
  const cleaned = head
    .replace(/\bauslandsums?\b.*$/i, " ")
    .replace(
      /\bumsatz\b(?:\s+vom)?(?:\s+\d{1,2}[./]\d{1,2}[./]\d{2,4})?/gi,
      " ",
    )
    .replace(/\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/g, " ")
    .replace(/\b\d{1,3}[.,]\d{2,}\b/g, " ")
    .replace(/\b\d{1,3}[.,]\d{1,3}\s*%/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return stripDottedShopPlace(cleaned);
}

function transactionWords(scrubbed: string): string[] {
  const parts = normalizeMerchantLabel(scrubbed).split(" ").filter(Boolean);
  const words: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const word = parts[i] ?? "";
    const next = parts[i + 1];
    if (word === "e" && next === "v") {
      words.push("ev");
      i += 1;
      continue;
    }
    if (/^\d{2,}$/.test(word)) continue;
    if (word.length === 1 && !/^\d$/.test(word)) continue;
    words.push(word);
  }
  return words;
}

/**
 * `KFC 658/FRANKFURT/DE` — the shop is everything before `/CITY/CC`.
 * The city is one word. A multi-word city is a street, not a card place,
 * so the word before the house number is not the shop.
 */
function cardSlashHead(text: string): {
  head: string;
  country: string | null;
} | null {
  const match =
    /^(.*?)\s*\/\s*([A-Za-z][A-Za-z-]{1,40})\s*\/\s*([A-Za-z]{2})\b/.exec(
      text.trim(),
    );
  if (!match?.[1] || !match[2] || !match[3]) return null;
  const head = match[1].trim();
  if (!head || head.includes("/")) return null;
  const code = match[3].toLowerCase();
  if (COUNTRY_LEGAL.has(code)) return { head, country: null };
  return { head, country: isoCountry(code) };
}

/**
 * `CC CITY CURRENCY` is the card place, not the shop.
 * It leads a slip (`DE FRANKFURT EUR … Lime`) or follows the Empfänger
 * (`Vercel` + `US COVINA USD`).
 */
function stripPlaceRun(words: readonly string[]): {
  words: string[];
  country: string | null;
} {
  for (let i = 0; i <= words.length - 3; i++) {
    const countryToken = words[i] ?? "";
    const city = words[i + 1] ?? "";
    const currency = words[i + 2] ?? "";
    const country = isoCountry(countryToken);
    if (
      !country ||
      COUNTRY_LEGAL.has(countryToken) ||
      !/^[a-z]{3,}$/.test(city) ||
      !CURRENCY_CODES.has(currency)
    ) {
      continue;
    }
    return {
      words: [...words.slice(0, i), ...words.slice(i + 3)],
      country,
    };
  }
  return { words: [...words], country: null };
}

/** `Unp3` is a plan code, not part of the brand. */
function isPlanCode(word: string): boolean {
  return word.length >= 4 && /[a-z]/.test(word) && /\d/.test(word);
}

function countryBesideDomain(text: string, domain: string): string | null {
  const escaped = domain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(
    `\\b([A-Za-z]{2})\\s+(?:www\\.)?${escaped}\\b`,
    "i",
  ).exec(text);
  const code = match?.[1]?.toLowerCase() ?? "";
  if (!code || COUNTRY_PARTICLE.has(code) || COUNTRY_LEGAL.has(code)) {
    return null;
  }
  return isoCountry(code);
}

function domainInBooking(text: string): string | null {
  const star = text.indexOf("*");
  const side = star >= 0 ? text.slice(star + 1) : text;
  const match = side.match(DOMAIN_IN_TEXT);
  if (!match?.[0]) return null;
  return canonicalMerchantDomain(match[0]);
}

type ParsedLogoLine = {
  words: string[];
  country: string | null;
  domain: string | null;
  slash: boolean;
  marker: boolean;
  generic: boolean;
};

function parseMerchantLogoLine(
  raw: string | null | undefined,
): ParsedLogoLine | null {
  if (!raw?.trim()) return null;
  const scrubbed = scrubBookingLine(raw);
  if (!scrubbed) return null;
  const slash = cardSlashHead(scrubbed);
  const domain =
    domainInBooking(slash?.head ?? scrubbed) ?? domainInBooking(scrubbed);
  const source = slash ? slash.head : scrubbed;
  let words = transactionWords(source).filter(
    (word) =>
      !LINE_NOISE.has(word) &&
      !RECEIPT_NOISE.has(word) &&
      !REFERENCE_STEMS.has(word),
  );
  const placed = slash ? { words, country: null } : stripPlaceRun(words);
  words = stripMerchantLogoRailPhrases(
    placed.words.filter((word) => !isPlanCode(word)).join(" "),
  )
    .split(" ")
    .filter(Boolean);
  if (slash) {
    const shop: string[] = [];
    for (const word of words) {
      if (shop.at(-1) !== word) shop.push(word);
    }
    words = shop;
  }
  const country =
    slash?.country ??
    placed.country ??
    countryFromTokens(words) ??
    (domain ? countryBesideDomain(scrubbed, domain) : null);
  return {
    words,
    country,
    domain,
    slash: Boolean(slash),
    marker: words.some((word) => COMPANY_MARKERS.has(word)),
    generic: words.some((word) => GENERIC.has(word)),
  };
}

function listedPersonWords(
  words: readonly string[],
  marker: boolean,
  slash: boolean,
): boolean {
  if (marker || words.length === 0) return false;
  const first = words[0] ?? "";
  if (
    isPersonalName([...words]) ||
    GIVEN_NAMES.has(first) ||
    SURNAMES.has(first)
  ) {
    return true;
  }
  // No company signal and a given name anywhere in a short line is a
  // person written surname first ("Kowalczyk Anna Miete"). Stays local.
  if (slash || words.some((word) => LEGAL_FORMS.has(word))) return false;
  return words.length <= 4 && words.some((word) => GIVEN_NAMES.has(word));
}

function descriptorFromWords(words: readonly string[]): string | null {
  let merchant = words.filter((word) => !CURRENCY_CODES.has(word));
  // Keep the legal form so a second pass still sees a company, and drop
  // the remittance that follows it. "Robert Bosch GmbH" must not come back
  // as a person.
  const formAt = merchant.findIndex((word) => LEGAL_FORMS.has(word));
  if (formAt >= 0) merchant = merchant.slice(0, formAt + 1);
  const descriptor = merchant.join(" ").slice(0, MERCHANT_LOGO_RESOLVE_MAX);
  if (descriptor.length < 3) return null;
  return descriptor;
}

/**
 * Shop words, ignoring a trailing country code already stored beside them.
 * "Starbucks New York US" is three shop words.
 */
function shopWordCount(descriptor: string, country: string | null): number {
  const words = descriptor.split(" ").filter(Boolean);
  const last = words.at(-1) ?? "";
  const trailing =
    country != null &&
    (last === country.toLowerCase() || (country === "GB" && last === "uk"));
  return trailing ? words.length - 1 : words.length;
}

function queryFromLine(
  line: ParsedLogoLine,
  logoDev: boolean,
): MerchantLogoTransactionQuery | null {
  if (line.domain) {
    return { kind: "domain", domain: line.domain, country: line.country };
  }
  if (line.generic || listedPersonWords(line.words, line.marker, line.slash)) {
    return null;
  }
  const descriptor = descriptorFromWords(line.words);
  if (!descriptor) return null;
  const count = shopWordCount(descriptor, line.country);
  // Two or three words with no legal form and no company marker are a
  // person or a TAN leftover. Logo.dev must not see them. A category lock
  // still uses the cleaned name.
  if (logoDev && !line.slash && !line.marker && count >= 2 && count <= 3) {
    return null;
  }
  return { kind: "text", descriptor, country: line.country };
}

/**
 * Cleaned shop for a category lock, including a two-word name.
 * Logo.dev uses `merchantLogoTransactionQuery`, which drops that name.
 */
export function merchantLogoBookingQuery(
  raw: string | null | undefined,
): MerchantLogoTransactionQuery | null {
  const line = parseMerchantLogoLine(raw);
  if (!line) return null;
  return queryFromLine(line, false);
}

/**
 * What Transaction may see for one booking line.
 * A printed domain wins. Otherwise the scrubbed merchant, plus a country
 * when the line names one (a trip abroad). People, bare noise, and an
 * unmarked two- or three-word name stay null.
 * Running it again on a text descriptor returns the same descriptor and country.
 */
export function merchantLogoTransactionQuery(
  raw: string | null | undefined,
): MerchantLogoTransactionQuery | null {
  const line = parseMerchantLogoLine(raw);
  if (!line) return null;
  return queryFromLine(line, true);
}

/**
 * Shop text a pin may see. The inbox title, not the purpose.
 * A payment rail or a generic booking type is not the shop, so the
 * purpose headline is used instead. A receipt slogan stays the title.
 */
export function merchantLogoPinText(raw: string): string {
  if (!raw.includes(BANK_BOOKING_MEMO_SEPARATOR)) return raw;
  const { title, memo } = parseBankBookingPayee(raw);
  if (title && (isPaymentRailName(title) || isGenericBookingType(title))) {
    const starred =
      shopFromRailStarName(title) ?? (memo ? shopFromRailStarName(memo) : null);
    if (starred) return starred;
    if (memo) return extractBookingHeadline(memo);
    return title;
  }
  return title || memo || raw;
}

/**
 * Text a pin searches. The shop title, then receipt noise, TAN phrases,
 * a card place, a plan code, and a currency.
 */
export function merchantLogoPhraseHaystack(
  raw: string | null | undefined,
): string {
  if (!raw?.trim()) return "";
  const scrubbed = scrubBookingLine(merchantLogoPinText(raw));
  if (!scrubbed) return "";
  const words = transactionWords(scrubbed).filter(
    (word) => !LINE_NOISE.has(word) && !RECEIPT_NOISE.has(word),
  );
  const stripped = stripMerchantLogoRailPhrases(words.join(" "))
    .split(" ")
    .filter(Boolean);
  const placed = stripPlaceRun(stripped);
  return placed.words
    .filter((word) => !isPlanCode(word) && !CURRENCY_CODES.has(word))
    .join(" ");
}

/**
 * Post the booking so a pin can match.
 * A listed person stays local. An unmarked name can still be posted;
 * the server does not send it to Logo.dev.
 */
export function merchantLogoShouldResolve(
  raw: string | null | undefined,
): boolean {
  if (!raw?.trim()) return false;
  if (merchantLogoTransactionQuery(raw)) return true;
  const line = parseMerchantLogoLine(raw);
  if (
    !line ||
    line.generic ||
    listedPersonWords(line.words, line.marker, line.slash)
  ) {
    return false;
  }
  return merchantLogoPhraseHaystack(raw)
    .split(" ")
    .some((word) => word.length >= 2);
}

/** The other order of a two-word name. A pin of one order does not apply. */
export function merchantLogoSwappedName(descriptor: string): string | null {
  const parts = descriptor.split(" ").filter(Boolean);
  if (parts.length !== 2) return null;
  const left = parts[0];
  const right = parts[1];
  if (!left || !right || left === right) return null;
  return `${right} ${left}`;
}

/**
 * How one booking line resolves before a vendor call.
 * A printed domain wins, then a pin on the shop text, then Logo.dev.
 */
export function merchantLogoPlannedMatch(
  raw: string,
  pins: readonly MerchantLogoPhrase[],
):
  | { kind: "domain"; domain: string }
  | { kind: "phrase"; domain: string }
  | { kind: "query"; descriptor: string; country: string | null }
  | { kind: "none" } {
  const query = merchantLogoTransactionQuery(raw);
  if (query?.kind === "domain") return { kind: "domain", domain: query.domain };
  const phrase = merchantLogoPhraseDomain(
    merchantLogoPhraseHaystack(raw),
    pins,
  );
  if (phrase) return { kind: "phrase", domain: phrase };
  if (!query) return { kind: "none" };
  return {
    kind: "query",
    descriptor: query.descriptor,
    country: query.country,
  };
}

/**
 * A short company name Brand Search may resolve when Transaction is off.
 * A card slip or a trip line is not a name. One or two words, or the
 * words in front of a legal form.
 */
export function merchantLogoBrandQuery(descriptor: string): string | null {
  let words = descriptor.split(" ").filter((word) => word.length > 0);
  const formAt = words.findIndex((word) => LEGAL_FORMS.has(word));
  if (formAt > 0) words = words.slice(0, formAt);
  if (words.length === 0 || words.length > 2) return null;
  if (words.some((word) => word.length < 3)) return null;
  return words.join(" ");
}

function compactBrand(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * True when a Search hit is the company we asked for.
 * "lime prime" may be Lime. "spar" is not Sparkasse.
 */
export function merchantLogoSearchAccepts(
  query: string,
  name: string,
): boolean {
  const left = compactBrand(query);
  const right = compactBrand(name);
  if (left.length < 3 || right.length < 3) return false;
  if (left === right || left.startsWith(right)) return true;
  const first = compactBrand(query.split(" ")[0] ?? "");
  if (first.length >= 3 && first === right) return true;
  return (
    right.startsWith(left) &&
    left.length >= 4 &&
    left.length / right.length >= 0.6
  );
}

/**
 * Cleaned company text. A person, an unmarked two- or three-word name,
 * and bare noise stay null. A printed domain is that host.
 * The raw line, the amount, and the IBAN are not returned.
 */
export function merchantLogoResolveInput(
  raw: string | null | undefined,
): string | null {
  const query = merchantLogoTransactionQuery(raw);
  if (!query) return null;
  return query.kind === "domain" ? query.domain : query.descriptor;
}
