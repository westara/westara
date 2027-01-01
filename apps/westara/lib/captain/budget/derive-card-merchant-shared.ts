/**
 * Card acquirer → real shop name.
 *
 * When Empfänger is only the processor (DZ BANK AG, SumUp, Payone, …) and the
 * Bankvermerk carries a POS slip, surface the merchant for rules, categories,
 * and display. A plain transfer to the same counterparty stays unchanged.
 */

/** Processors / acquirers that hide the shop behind Cdtr. */
const CARD_PROCESSOR_PATTERNS: readonly RegExp[] = [
  /\bdz\s*bank(?:\s+ag)?\b/i,
  /\bpayone(?:\s+gmbh)?\b/i,
  /\bconcardis\b/i,
  /\bnexi\b/i,
  /\bworldline\b/i,
  /\bsumup\b/i,
  /\badyen\b/i,
  /\bstripe(?:\s+payments?(?:\s+europe)?(?:\s+ltd)?)?\b/i,
  /\bwirecard\b/i,
  /\bvr[\s-]?payment\b/i,
  /\bsg[\s-]?vr[\s-]?payment\b/i,
  /\btelecash\b/i,
  /\bfiserv\b/i,
  /\bsix\s+payment(?:s)?(?:\s+services)?\b/i,
  /\bingenico\b/i,
  /\bcomputop\b/i,
  /\belavon\b/i,
  /\bfirst\s*data\b/i,
];

/** Strip legal-form noise before processor matching. */
const LEGAL_FORM_TAIL =
  /\s+(?:gmbh|ag|se|kg|ohg|ug|ltd\.?|limited|llc|inc\.?|corp\.?|sa|s\.?a\.?r\.?l\.?|bv|nv|plc|e\.?\s*v\.?)\s*\.?$/i;

/** POS slip: Merchant/City/CC/… or Merchant//City. */
const CARD_SLASH_PATTERN =
  /^.+?\/(?:\/)?[^/\n]+\/(?:[A-Z]{2,3}|DE|AT|CH|NL|FR|IT|ES|US|GB|BE|LU|PL)\b/i;

/** Girocard / ELV markers in German bank slips. */
const CARD_MARKER_PATTERN = /\b(?:ECTL|ELV|Ortszeit|Kartenzahlung|girocard)\b/i;

/** `SUMUP *CAFE` / `Payone *Shop`. */
const RAIL_STAR_PATTERN = /^(.+?)\s*\*\s*(.+)$/;

/** `SUMUP .TRAUBENGLUECK` / `PAYPAL-.ESPRESSO 30SEC` / `PAYPAL .SHOP`. */
const RAIL_DOT_PREFIX_PATTERN =
  /^(?:sumup|paypal|zettle|izettle|sq|square|payone|adyen|stripe|concardis|nexi|worldline)\s*(?:[-–—]?\.|\*)\s*(.+)$/i;

/** Brands that should keep a fixed casing after ALL-CAPS cleanup. */
const BRAND_CASING: Readonly<Record<string, string>> = {
  rewe: "REWE",
  aldi: "ALDI",
  lidl: "Lidl",
  edeka: "EDEKA",
  ikea: "IKEA",
  bmw: "BMW",
  dm: "dm",
  rossmann: "Rossmann",
  "h&m": "H&M",
  mcdonalds: "McDonald's",
  "mcdonald's": "McDonald's",
  paypal: "PayPal",
  netflix: "Netflix",
  spotify: "Spotify",
};

export type DeriveCardMerchantInput = {
  counterpartyName: string | null | undefined;
  remittance: string | null | undefined;
};

function cleanField(raw: string | null | undefined): string | null {
  const cleaned = (raw ?? "").replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : null;
}

function stripLegalForm(name: string): string {
  let current = name.trim();
  for (let i = 0; i < 3; i += 1) {
    const next = current.replace(LEGAL_FORM_TAIL, "").trim();
    if (next === current) break;
    current = next;
  }
  return current;
}

/** True when Empfänger is a known card processor / acquirer. */
export function isCardPaymentProcessor(
  name: string | null | undefined,
): boolean {
  return matchCardPaymentProcessor(name) != null;
}

/**
 * Canonical processor label for quiet UI hints (`über DZ BANK AG`).
 * Returns null when the name is not a known card processor.
 */
export function matchCardPaymentProcessor(
  name: string | null | undefined,
): string | null {
  const cleaned = cleanField(name);
  if (!cleaned) return null;
  const core = stripLegalForm(cleaned);
  for (const pattern of CARD_PROCESSOR_PATTERNS) {
    if (pattern.test(cleaned) || pattern.test(core)) {
      return cleaned;
    }
  }
  return null;
}

function hasCardRemittancePattern(remittance: string): boolean {
  if (CARD_MARKER_PATTERN.test(remittance)) return true;
  if (CARD_SLASH_PATTERN.test(remittance)) return true;
  if (/\/\//.test(remittance)) return true;
  return false;
}

function shopFromRailStar(name: string): string | null {
  const star = RAIL_STAR_PATTERN.exec(name);
  if (star) {
    const rail = star[1]?.trim() ?? "";
    const shop = star[2]?.trim() ?? "";
    if (
      shop.length >= 2 &&
      (matchCardPaymentProcessor(rail) ||
        /\b(?:sumup|paypal|zettle|izettle|sq|square)\b/i.test(rail))
    ) {
      return shop;
    }
  }
  const dot = RAIL_DOT_PREFIX_PATTERN.exec(name);
  if (dot) {
    const shop = dot[1]?.trim() ?? "";
    if (shop.length >= 2) return shop;
  }
  return null;
}

/**
 * Cut merchant off a POS remittance before city / country / terminal noise.
 */
export function extractCardMerchantFromRemittance(
  remittance: string,
): string | null {
  const cleaned = remittance.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;

  const scheme = cleaned.search(/\/\//);
  if (scheme >= 2) {
    return cleaned.slice(0, scheme).replace(/\/+$/, "").trim() || null;
  }

  // Merchant/City/CC/… — take the first slash segment when a country code follows.
  const countrySlash = cleaned.search(
    /\/(?:[A-ZÄÖÜ][^/\n]*)\/(?:[A-Z]{2,3})\b/i,
  );
  if (countrySlash >= 2) {
    return cleaned.slice(0, countrySlash).replace(/\/+$/, "").trim() || null;
  }

  const firstSlash = cleaned.indexOf("/");
  if (firstSlash >= 2 && hasCardRemittancePattern(cleaned)) {
    const head = cleaned.slice(0, firstSlash).replace(/\/+$/, "").trim();
    if (head.length >= 2) return head;
  }

  // Marker-only slips without a clean slash (rare) — do not invent a name.
  return null;
}

function applyBrandCasing(word: string): string {
  const key = word.toLowerCase().replace(/['']/g, "'");
  const brand = BRAND_CASING[key];
  if (brand) return brand;
  if (word.length <= 2) return word.toUpperCase();
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** Title-case ALL-CAPS merchant names; leave mixed case alone. */
export function toReadableMerchantCase(name: string): string {
  const trimmed = name.replace(/\s+/g, " ").trim();
  if (!trimmed) return trimmed;
  const letters = trimmed.replace(/[^A-Za-zÄÖÜäöüß]/g, "");
  if (!letters) return trimmed;
  const isAllCaps = letters === letters.toUpperCase();
  if (!isAllCaps) return trimmed;
  return trimmed
    .split(/(\s+|[-/&+])/g)
    .map((part) => {
      if (/^\s+$/.test(part) || /^[-/&+]$/.test(part)) return part;
      return applyBrandCasing(part);
    })
    .join("");
}

/**
 * Display-only merchant label. Does not write storage.
 * Title-cases ALL-CAPS, keeps known brand casing, drops legal forms,
 * branch numbers, a repeated trailing city, and a cut-off trailing "G".
 */
const COMPOUND_LEGAL_FORM =
  /\b(?:gmbh|se|ag)\s*(?:&|\+|und)\s*co\.?\s*(?:kg|ohg|kgaa)\b\.?/gi;
const EK_LEGAL_FORM = /\be\.?\s*k\.?(?![A-Za-zÄÖÜäöüß])/gi;
const SIMPLE_LEGAL_FORM =
  /\b(?:gmbh|ag|se|kg|ohg|ug|ltd|limited|llc|inc|plc|bv|nv|kgaa)\b\.?/gi;
const STORE_NUMBER = /^\d{3,5}$/;
const YEAR_NUMBER = /^(?:19|20)\d{2}$/;
const ID_LABEL = /^(?:nr|no|kdnr|knr|pid|abo|ref|rg|kd|kn|kundenr|beleg)\.?$/i;

function collapsePayeeSpaces(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function stripLegalForms(name: string): string {
  let current = name;
  for (let i = 0; i < 3; i += 1) {
    COMPOUND_LEGAL_FORM.lastIndex = 0;
    EK_LEGAL_FORM.lastIndex = 0;
    SIMPLE_LEGAL_FORM.lastIndex = 0;
    const next = collapsePayeeSpaces(
      current
        .replace(COMPOUND_LEGAL_FORM, " ")
        .replace(EK_LEGAL_FORM, " ")
        .replace(SIMPLE_LEGAL_FORM, " ")
        .replace(/(?:^|\s)[&+](?=\s|$)/g, " ")
        .replace(/[.,]+(?=\s|$)/g, ""),
    );
    if (!next || next === current) break;
    current = next;
  }
  return current;
}

/** "GmbH & Co. KG" and nothing else. */
export function isLegalFormOnly(text: string): boolean {
  const rest = text
    .replace(COMPOUND_LEGAL_FORM, " ")
    .replace(EK_LEGAL_FORM, " ")
    .replace(SIMPLE_LEGAL_FORM, " ");
  return text.trim().length > 0 && !/[\p{L}\p{N}]/u.test(rest);
}

function stripStoreNumbers(name: string): string {
  const parts = name.split(" ").filter(Boolean);
  const kept: string[] = [];
  for (const part of parts) {
    const prev = kept[kept.length - 1]?.replace(/[.:]$/g, "") ?? "";
    if (
      STORE_NUMBER.test(part) &&
      !YEAR_NUMBER.test(part) &&
      !ID_LABEL.test(prev)
    ) {
      continue;
    }
    kept.push(part);
  }
  return kept.join(" ");
}

function tokenKey(token: string): string {
  return token.toLowerCase().replace(/[.,]/g, "");
}

/** Drop a trailing city token or phrase that repeats the one before it. */
function stripRepeatedTrailingCity(name: string): string {
  const parts = name.split(" ").filter(Boolean);
  if (parts.length < 2) return name;
  const last = parts[parts.length - 1] ?? "";
  const prev = parts[parts.length - 2] ?? "";
  if (tokenKey(last) === tokenKey(prev)) {
    parts.pop();
  }
  for (const size of [3, 2] as const) {
    if (parts.length < size * 2) continue;
    const tail = parts.slice(-size).map(tokenKey).join(" ");
    const prev = parts
      .slice(-size * 2, -size)
      .map(tokenKey)
      .join(" ");
    if (tail && tail === prev) {
      parts.splice(parts.length - size, size);
      break;
    }
  }
  return parts.join(" ");
}

/** A cut-off legal tail: "ROSSMANN G". A one-token name stays. */
function stripTruncatedTail(name: string): string {
  const parts = name.split(" ").filter(Boolean);
  if (parts.length < 2) return name;
  const last = parts[parts.length - 1] ?? "";
  if (/^g\.?$/i.test(last)) parts.pop();
  return parts.join(" ");
}

export function cleanPayeeDisplayName(name: string): string {
  const trimmed = collapsePayeeSpaces(name);
  if (!trimmed) return "";
  let current = stripLegalForms(trimmed);
  current = stripStoreNumbers(current);
  for (let i = 0; i < 3; i += 1) {
    const next = stripRepeatedTrailingCity(stripTruncatedTail(current));
    if (!next || next === current) break;
    current = next;
  }
  current = stripLegalForms(current);
  current = current.replace(/^[\s.&+/-]+|[\s.&+/-]+$/g, "").trim();
  if (!current) return trimmed;
  return toReadableMerchantCase(current);
}

/**
 * When counterparty is a card processor and remittance (or `Rail *Shop`)
 * names the merchant, return a cleaned shop label. Otherwise null.
 */
export function deriveCardMerchant(
  input: DeriveCardMerchantInput,
): string | null {
  const counterpart = cleanField(input.counterpartyName);
  const remittance = cleanField(input.remittance);

  if (counterpart) {
    const starShop = shopFromRailStar(counterpart);
    if (starShop) {
      return toReadableMerchantCase(starShop);
    }
  }

  if (!counterpart || !matchCardPaymentProcessor(counterpart)) {
    return null;
  }

  if (!remittance || !hasCardRemittancePattern(remittance)) {
    return null;
  }

  const rawMerchant = extractCardMerchantFromRemittance(remittance);
  if (!rawMerchant) return null;
  const unwrapped = shopFromRailStar(rawMerchant) ?? rawMerchant;
  if (matchCardPaymentProcessor(unwrapped)) return null;

  const readable = toReadableMerchantCase(unwrapped);
  if (!readable || readable.length < 2) return null;
  if (readable.toLowerCase() === counterpart.toLowerCase()) return null;
  return readable;
}
