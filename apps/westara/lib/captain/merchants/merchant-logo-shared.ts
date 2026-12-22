/**
 * Curated merchant → domain list for booking logos.
 * A known phrase resolves here. Any other company is cleaned first
 * (`merchant-logo-query-shared`) and only that label may be sent to Logo.dev.
 */

import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";

/**
 * How long a stored logo stays fresh. The row is not deleted.
 * The next view after this asks Logo.dev again, so a rebrand can land.
 */
export const MERCHANT_LOGO_READY_MS = 30 * 24 * 60 * 60 * 1000;
/** A miss is retried on the same window. Logo.dev may not have had the brand yet. */
export const MERCHANT_LOGO_MISSING_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * Transaction matched a domain but Brand has no id yet (not indexed).
 * Asked again after a week instead of a month.
 */
export const MERCHANT_LOGO_UNTRUSTED_MS = 7 * 24 * 60 * 60 * 1000;

export type MerchantLogoTheme = "light" | "dark";

const LOGO_IMAGE_TYPES = new Set(["image/webp", "image/png", "image/jpeg"]);

/**
 * webp, png, or jpeg. SVG and every other image type are refused.
 * The header may carry a charset parameter; only the media type is kept.
 */
export function logoImageContentType(
  header: string | null | undefined,
): string | null {
  const type = (header ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  return LOGO_IMAGE_TYPES.has(type) ? type : null;
}

/** Query value for the logo route. Anything other than `dark` stays light. */
export function merchantLogoThemeFromQuery(
  value: string | null | undefined,
): MerchantLogoTheme {
  return value === "dark" ? "dark" : "light";
}

export type MerchantLogoCacheView = {
  status: "ready" | "missing";
  fresh: boolean;
  hasLight: boolean;
  hasDark: boolean;
};

export type MerchantLogoCacheAction =
  | { action: "hit"; variant: MerchantLogoTheme }
  | { action: "backfill-dark" }
  | { action: "refetch" }
  | { action: "absent" };

/**
 * What to do with one shared cache row.
 * A fresh light file with no dark file is backfilled, not served as dark.
 */
export function merchantLogoCacheAction(
  row: MerchantLogoCacheView | null,
  theme: MerchantLogoTheme,
): MerchantLogoCacheAction {
  if (!row?.fresh) return { action: "refetch" };
  if (row.status !== "ready" || !row.hasLight) return { action: "absent" };
  if (theme === "dark") {
    if (row.hasDark) return { action: "hit", variant: "dark" };
    return { action: "backfill-dark" };
  }
  return { action: "hit", variant: "light" };
}

/**
 * A booking leaves a fresh miss alone for 30 days.
 * A pin sets refreshMiss so Logo.dev is asked now.
 * A pinned domain is asked again while the stored file is missing.
 */
export function merchantLogoMissIsFinal(
  action: MerchantLogoCacheAction,
  refreshMiss = false,
): boolean {
  return action.action === "absent" && !refreshMiss;
}

export function merchantLogoShouldRefreshMiss(
  pinned: boolean,
  action: MerchantLogoCacheAction,
  refreshMiss = false,
): boolean {
  return refreshMiss || (pinned && action.action === "absent");
}

/** Decoded logo bytes. A 128px webp is far smaller. */
export const MERCHANT_LOGO_MAX_BYTES = 64 * 1024;

export type MerchantLogoPhrase = {
  phrase: string;
  domain: string;
};

export function normalizeMerchantLabel(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Bank text first, then the stored payee. Used for a local match. */
export function merchantLogoPayeeSource(
  payee: string | null | undefined,
  bankPayee: string | null | undefined,
): string {
  return [bankPayee, payee].filter((part) => Boolean(part?.trim())).join(" ");
}

/**
 * Text a booking may turn into a company logo.
 * Kontotransfer moves money between account holders, so it is never a shop.
 */
export function merchantLogoBookingSource(input: {
  payee: string | null | undefined;
  bankPayee?: string | null;
  category: string;
}): string {
  if (isBudgetAccountTransferCategory(input.category)) return "";
  return merchantLogoPayeeSource(input.payee, input.bankPayee);
}

/** Subdomain labels that are not the shop. */
const HOST_LABEL_NOISE = new Set([
  "account",
  "api",
  "app",
  "billing",
  "cdn",
  "email",
  "link",
  "login",
  "mail",
  "mobile",
  "pay",
  "pending",
  "secure",
  "shop",
  "static",
  "support",
  "www",
]);

/**
 * Shop word for a pin stored as a registrable hostname.
 * `vercel.com` matches Vercel. `amazon.co.uk` matches amazon.
 * A subdomain pin such as `pending.uber.com` stays on its full phrase.
 */
function brandFromHostnamePhrase(phrase: string): string | null {
  const host = phrase.trim().toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || !/^[a-z0-9.-]+$/.test(host)) return null;
  const labels = host.split(".").filter((label) => label.length > 0);
  if (labels.some((label) => label.length > 63 || label.startsWith("-"))) {
    return null;
  }
  const core = labels[0] === "www" ? labels.slice(1) : labels;
  const tld = core.at(-1) ?? "";
  const second = core.at(-2) ?? "";
  if (!/^[a-z]{2,24}$/.test(tld) || !second) return null;
  const compound =
    (second === "co" ||
      second === "com" ||
      second === "org" ||
      second === "net") &&
    tld.length === 2;
  if (compound) {
    if (core.length !== 3) return null;
  } else if (core.length !== 2) {
    return null;
  }
  const brand = compound ? (core[0] ?? "") : second;
  if (brand.length < 3 || HOST_LABEL_NOISE.has(brand)) return null;
  return brand;
}

/**
 * TAN and app-auth phrases. Dropped as a whole unit so "SecureGo plus"
 * does not leave the word plus behind.
 */
const RAIL_PHRASES = [
  "securego plus",
  "push tan",
  "chip tan",
  "mobile tan",
  "photo tan",
] as const;

const RAIL_TOKENS = new Set([
  "securego",
  "pushtan",
  "chiptan",
  "mobiletan",
  "phototan",
]);

/**
 * Not the shop. Skipped when a short pin looks for the first shop word.
 * Receipt noise and booking-type words, so "Kartenzahlung REWE" heads at rewe.
 */
const PHRASE_HEAD_NOISE = new Set([
  "adyen",
  "ausland",
  "auslandsum",
  "auslandsums",
  "basislastschrift",
  "bic",
  "cred",
  "dank",
  "danke",
  "dauerauftrag",
  "elv",
  "entgelt",
  "eref",
  "fil",
  "filial",
  "filiale",
  "gebuehr",
  "girocard",
  "gutschrift",
  "hauptkarte",
  "iban",
  "kartenzahlung",
  "kartenumsatz",
  "klarna",
  "kurs",
  "lastschrift",
  "maestro",
  "mastercard",
  "mref",
  "paypal",
  "pid",
  "sagt",
  "sepa",
  "stripe",
  "sumup",
  "umsatz",
  "visa",
  "zahlung",
]);

/** A one-word pin this short matches only the first shop word. */
const SHORT_PIN_MAX = 4;

/** Drop TAN phrases, then a lone TAN token. Longest phrase first. */
export function stripMerchantLogoRailPhrases(label: string): string {
  let padded = ` ${label.trim()} `;
  for (const phrase of RAIL_PHRASES) {
    padded = padded.replaceAll(` ${phrase} `, " ");
  }
  return padded
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0 && !RAIL_TOKENS.has(word))
    .join(" ");
}

function isPhraseHeadSkip(token: string): boolean {
  if (PHRASE_HEAD_NOISE.has(token) || /^\d+$/.test(token)) return true;
  if (token.length <= 1) return true;
  return token.length >= 4 && /[a-z]/.test(token) && /\d/.test(token);
}

/**
 * Domain when a pinned phrase is a whole phrase in the text.
 * The longest phrase wins. A shorter word inside a longer token does not.
 * A one-word pin of four letters or fewer matches only the first shop word.
 * A hostname pin also matches its shop word, under that same rule.
 */
export function merchantLogoPhraseDomain(
  text: string | null | undefined,
  pins: readonly MerchantLogoPhrase[],
): string | null {
  const label = stripMerchantLogoRailPhrases(
    normalizeMerchantLabel(text ?? ""),
  );
  if (!label || pins.length === 0) return null;
  const head = label.split(" ").find((token) => !isPhraseHeadSkip(token)) ?? "";
  const padded = ` ${label} `;
  let best: { phrase: string; domain: string } | null = null;
  for (const pin of pins) {
    const phrases = [normalizeMerchantLabel(pin.phrase)];
    const brand = brandFromHostnamePhrase(pin.phrase);
    if (brand) phrases.push(brand);
    for (const phrase of phrases) {
      if (!phrase || !pin.domain) continue;
      const parts = phrase.split(" ").filter(Boolean);
      const only = parts.length === 1 ? parts[0] : null;
      const short = only != null && only.length <= SHORT_PIN_MAX;
      if (short) {
        if (only !== head) continue;
      } else if (!padded.includes(` ${phrase} `)) {
        continue;
      }
      if (!best || phrase.length > best.phrase.length) {
        best = { phrase, domain: pin.domain };
      }
    }
  }
  return best?.domain ?? null;
}

export function merchantLogoIsFresh(
  fetchedAt: Date,
  status: "ready" | "missing",
  now: number,
): boolean {
  const ttl =
    status === "ready" ? MERCHANT_LOGO_READY_MS : MERCHANT_LOGO_MISSING_MS;
  return now - fetchedAt.getTime() < ttl;
}

/**
 * One-letter stand-in when a booking has no logo, so payee names line up
 * with logoed rows. Null when the label has no letter or digit.
 */
export function merchantMonogram(
  label: string | null | undefined,
): string | null {
  const match = label?.match(/[\p{L}\p{N}]/u);
  return match ? match[0].toLocaleUpperCase() : null;
}
