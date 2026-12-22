/**
 * Shared PII redaction for logs and Sentry.
 * Foundations-only — no captain-domain imports (logger + edge-safe).
 */

/**
 * IBAN lengths per country (SWIFT IBAN registry). A candidate only counts as an
 * IBAN when its country is listed, its length matches, and mod-97 == 1. That
 * keeps ISINs, "KW42 Einkauf", UUIDs and following words intact.
 */
const IBAN_LENGTH: Readonly<Record<string, number>> = {
  AD: 24,
  AE: 23,
  AL: 28,
  AT: 20,
  AZ: 28,
  BA: 20,
  BE: 16,
  BG: 22,
  BH: 22,
  BI: 27,
  BR: 29,
  BY: 28,
  CH: 21,
  CR: 22,
  CY: 28,
  CZ: 24,
  DE: 22,
  DJ: 27,
  DK: 18,
  DO: 28,
  EE: 20,
  EG: 29,
  ES: 24,
  FI: 18,
  FK: 18,
  FO: 18,
  FR: 27,
  GB: 22,
  GE: 22,
  GI: 23,
  GL: 18,
  GR: 27,
  GT: 28,
  HN: 28,
  HR: 21,
  HU: 28,
  IE: 22,
  IL: 23,
  IQ: 23,
  IS: 26,
  IT: 27,
  JO: 30,
  KW: 30,
  KZ: 20,
  LB: 28,
  LC: 32,
  LI: 21,
  LT: 20,
  LU: 20,
  LV: 21,
  LY: 25,
  MC: 27,
  MD: 24,
  ME: 22,
  MK: 19,
  MN: 20,
  MR: 27,
  MT: 31,
  MU: 30,
  NI: 28,
  NL: 18,
  NO: 15,
  OM: 23,
  PK: 24,
  PL: 28,
  PS: 29,
  PT: 25,
  QA: 29,
  RO: 24,
  RS: 22,
  RU: 33,
  SA: 24,
  SC: 31,
  SD: 18,
  SE: 24,
  SI: 19,
  SK: 24,
  SM: 27,
  SO: 23,
  ST: 25,
  SV: 28,
  TL: 23,
  TN: 24,
  TR: 26,
  UA: 29,
  VA: 22,
  VG: 24,
  XK: 20,
  YE: 30,
};

/**
 * BBAN structure (SWIFT IBAN registry): n = digit, a = letter, c = alphanumeric.
 * The near pass rejects a letter on "n" and a digit on "a". Kind "c" is either.
 * Countries not listed fall back to a digit-ratio rule.
 */
const IBAN_BBAN: Readonly<Record<string, string>> = {
  AD: "4n4n12c",
  AE: "3n16n",
  AL: "8n16c",
  AT: "5n11n",
  AZ: "4a20c",
  BA: "3n3n8n2n",
  BE: "3n7n2n",
  BG: "4a4n2n8c",
  BH: "4a14c",
  BR: "8n5n10n1a1c",
  BY: "4c4n16c",
  CH: "5n12c",
  CR: "4n14n",
  CY: "3n5n16c",
  CZ: "4n6n10n",
  DE: "8n10n",
  DK: "4n9n1n",
  DO: "4c20n",
  EE: "2n2n11n1n",
  EG: "4n4n17n",
  ES: "4n4n1n1n10n",
  FI: "3n11n",
  FO: "4n9n1n",
  FR: "5n5n11c2n",
  GB: "4a6n8n",
  GE: "2a16n",
  GI: "4a15c",
  GL: "4n9n1n",
  GR: "3n4n16c",
  GT: "4c20c",
  HR: "7n10n",
  HU: "3n4n1n15n1n",
  IE: "4a6n8n",
  IL: "3n3n13n",
  IS: "4n2n6n10n",
  IT: "1a5n5n12c",
  JO: "4a4n18c",
  KW: "4a22c",
  KZ: "3n13c",
  LB: "4n20c",
  LC: "4a24c",
  LI: "5n12c",
  LT: "5n11n",
  LU: "3n13c",
  LV: "4a13c",
  MC: "5n5n11c2n",
  MD: "2c18c",
  ME: "3n13n2n",
  MK: "3n10c2n",
  MR: "5n5n11n2n",
  MT: "4a5n18c",
  MU: "4a2n2n12n3n3a",
  NL: "4a10n",
  NO: "4n6n1n",
  PK: "4a16c",
  PL: "8n16n",
  PS: "4a21c",
  PT: "4n4n11n2n",
  QA: "4a21c",
  RO: "4a16c",
  RS: "3n13n2n",
  SA: "2n18c",
  SC: "4a2n2n16n3a",
  SE: "3n16n1n",
  SI: "5n8n2n",
  SK: "4n6n10n",
  SM: "1a5n5n12c",
  TN: "2n3n13n2n",
  TR: "5n1n16c",
  UA: "6n19c",
  VA: "3n15n",
  VG: "4a16n",
  XK: "4n10n2n",
};

type BbanSlot = "n" | "a" | "c";

/** Per-position BBAN kinds for a country, or null when it has no structure. */
function bbanKindMask(country: string): BbanSlot[] | null {
  const spec = IBAN_BBAN[country];
  if (!spec) return null;
  const mask: BbanSlot[] = [];
  for (const [, count, kind] of spec.matchAll(/(\d+)([nac])/g)) {
    if (kind !== "n" && kind !== "a" && kind !== "c") continue;
    for (let i = 0; i < Number(count); i += 1) mask.push(kind);
  }
  return mask;
}

/** Letter allowed on "a" or "c". Off by one, a neighbour slot counts. */
function bbanLetterOk(
  mask: readonly BbanSlot[],
  index: number,
  offByOne: boolean,
): boolean {
  const slots = offByOne ? [index - 1, index, index + 1] : [index];
  return slots.some((slot) => {
    const kind = mask[slot];
    return kind === "a" || kind === "c";
  });
}

/**
 * "a" requires a letter. Off by one, a digit is allowed when a neighbour
 * slot is not "a" (the extra or missing character shifted it in).
 */
function bbanDigitOk(
  mask: readonly BbanSlot[],
  index: number,
  offByOne: boolean,
): boolean {
  if (mask[index] !== "a") return true;
  if (!offByOne) return false;
  const left = mask[index - 1];
  const right = mask[index + 1];
  return (
    (left !== undefined && left !== "a") ||
    (right !== undefined && right !== "a")
  );
}

/** Exposed for the registry consistency test. */
export function ibanRegistryForTest(): {
  length: Readonly<Record<string, number>>;
  bban: Readonly<Record<string, string>>;
} {
  return { length: IBAN_LENGTH, bban: IBAN_BBAN };
}

/**
 * Candidate: country + 2 check digits, then up to 9 groups of 1–4 alphanumerics.
 * Between groups at most one separator: ASCII/Unicode space (NBSP, narrow NBSP,
 * U+2000–U+200A, ideographic), tab, dot, dash, soft hyphen, slash, or one line break.
 * `(?<=[Ii][Bb][Aa][Nn])` catches "IBANDE89…" / "ibanDE89…" glued to the label.
 */
const IBAN_CANDIDATE =
  /(?:\b|(?<=[Ii][Bb][Aa][Nn]))([A-Za-z]{2}\d{2})((?:(?:[ \t\u00a0\u00ad\u202f\u2000-\u200a\u3000./-]|\r?\n)?[A-Za-z0-9]{1,4}){3,9})/g;

function ibanMod97(compact: string): boolean {
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let rest = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const value = code >= 65 ? code - 55 : code - 48;
    rest = value >= 10 ? (rest * 100 + value) % 97 : (rest * 10 + value) % 97;
  }
  return rest === 1;
}

/** True for a structurally valid IBAN (any separators allowed). */
export function isValidIban(raw: string): boolean {
  const compact = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const length = IBAN_LENGTH[compact.slice(0, 2)];
  return (
    length !== undefined &&
    compact.length === length &&
    /^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(compact) &&
    ibanMod97(compact)
  );
}

/**
 * Length in `match` (original chars) that holds exactly `wanted` alphanumerics,
 * or -1 when the cut would land inside a group.
 */
function cutAfterAlnum(match: string, wanted: number): number {
  let seen = 0;
  for (let i = 0; i < match.length; i += 1) {
    if (/[A-Za-z0-9]/.test(match[i] ?? "")) {
      seen += 1;
      if (seen === wanted) {
        const next = match[i + 1] ?? "";
        return /[A-Za-z0-9]/.test(next) ? -1 : i + 1;
      }
    }
  }
  return -1;
}

type IbanCut = (match: string, length: number) => number;

const SEPARATOR = /[ \t\u00a0\u00ad\u202f\u2000-\u200a\u3000./-]|\r?\n/g;

function separatorKind(sep: string): "space" | "dash" | "dot" | "slash" {
  if (sep === "-" || sep === "\u00ad") return "dash";
  if (sep === ".") return "dot";
  if (sep === "/") return "slash";
  return "space"; // spaces, NBSP, tabs and the one allowed line break
}

/**
 * Groups of a candidate head, or null when separator kinds are mixed
 * (space, dash, dot, slash). A slash date is never joined onto a spaced IBAN.
 */
function headGroups(head: string): string[] | null {
  const kinds = new Set((head.match(SEPARATOR) ?? []).map(separatorKind));
  if (kinds.size > 1) return null;
  return head.split(SEPARATOR).filter((group) => group.length > 0);
}

/**
 * Near-IBAN shape check for one cut (`wanted` alphanumerics, length ±1 allowed).
 * - One separator kind; if separated, the first group is exactly CC+2 digits
 *   (4 chars) and every later group 3–5 chars (print groups of 4 ± a typo).
 *   So "FR0000120271 und …" (first group 12) and dates (groups of 2) fail.
 * - No later group is letters-only unless the registry allows letters there.
 * - Kind "n" rejects a letter; kind "a" requires a letter; kind "c" is either.
 *   Off by one, a letter may sit in a neighbour slot and a digit may sit in an
 *   "a" slot that borders a non-"a" slot. Without a registry entry: ≥70 %
 *   digits and no run of 3+ letters.
 * - The last group holds a digit, so a following word never completes it.
 */
function nearShapeOk(
  head: string,
  country: string,
  offByOne: boolean,
): boolean {
  const groups = headGroups(head);
  if (!groups || groups.length === 0) return false;
  if (groups.length > 1) {
    if ((groups[0] ?? "").length !== 4) return false;
    for (const group of groups.slice(1, -1)) {
      if (group.length < 3 || group.length > 5) return false;
    }
    const lastGroup = groups.at(-1) ?? "";
    if (lastGroup.length > 5) return false;
  }
  if (!/\d/.test(groups.at(-1) ?? "")) return false;
  const bban = groups.join("").slice(4).toUpperCase();
  const mask = bbanKindMask(country);
  if (mask) {
    for (let i = 0; i < bban.length; i += 1) {
      const ch = bban[i] ?? "";
      if (/[A-Z]/.test(ch)) {
        if (!bbanLetterOk(mask, i, offByOne)) return false;
      } else if (!bbanDigitOk(mask, i, offByOne)) {
        return false;
      }
    }
    return true;
  }
  if (groups.slice(1).some((group) => /^[A-Za-z]+$/.test(group))) return false;
  if (/[A-Z]{3,}/.test(bban)) return false;
  const digits = bban.replace(/\D/g, "").length;
  return bban.length > 0 && digits / bban.length >= 0.7;
}

/** Near-IBAN (typos): registry country + 2 digits, length ±1, no checksum. */
const nearCut: IbanCut = (match, length) => {
  const country = match.slice(0, 2).toUpperCase();
  for (const wanted of [length, length + 1, length - 1]) {
    const cut = cutAfterAlnum(match, wanted);
    if (cut <= 0) continue;
    if (nearShapeOk(match.slice(0, cut), country, wanted !== length))
      return cut;
  }
  return -1;
};

/**
 * Shared scanner over IBAN_CANDIDATE. A failed candidate only advances one
 * character, so "KW42 DE89 3704 …" still finds the IBAN that starts inside it.
 * Limit: an IBAN split by two or more line breaks is not caught (by design,
 * to avoid joining separate lines).
 */
function redactIbanCandidates(
  text: string,
  replacement: string,
  cutFor: IbanCut,
): string {
  if (!text) return text;
  const re = new RegExp(IBAN_CANDIDATE.source, "g");
  let out = "";
  let last = 0;
  let found = re.exec(text);
  while (found) {
    const match = found[0];
    const length = IBAN_LENGTH[match.slice(0, 2).toUpperCase()];
    const cut = length === undefined ? -1 : cutFor(match, length);
    const head = cut < 0 ? "" : match.slice(0, cut);
    if (cut > 0 && (head.match(/\n/g) ?? []).length <= 1) {
      out += text.slice(last, found.index) + replacement;
      last = found.index + cut;
      re.lastIndex = last;
    } else {
      re.lastIndex = found.index + 1;
    }
    found = re.exec(text);
  }
  return out + text.slice(last);
}

/** Separator chars the valid pass skips: Unicode spaces, tab, line break, - . / and soft hyphen. */
const VALID_SEPARATOR = /[\s\u00a0\u00ad\u202f\u2000-\u200a\u3000./-]/;
/**
 * Longest separator run between two alphanumerics (e.g. ". " + NBSP).
 * A line break and the indent spaces after it count as one.
 */
const VALID_MAX_SEPARATOR_RUN = 3;
const IBAN_START = /(?:\b|(?<=[Ii][Bb][Aa][Nn]))[A-Za-z]{2}\d{2}/g;

/**
 * End index of a valid IBAN starting at `start`, or -1.
 * Tokenizes forward: alphanumerics are collected, separator runs (any mix of
 * the chars above, ≤3, ≤1 line break) are skipped. A line break and the indent
 * spaces after it count as one toward that run. When the collected string
 * reaches the country length it must end on a token boundary and pass mod-97.
 */
function validIbanEnd(text: string, start: number): number {
  const country = text.slice(start, start + 2).toUpperCase();
  const length = IBAN_LENGTH[country];
  if (length === undefined) return -1;
  let compact = "";
  let run = 0;
  let newlines = 0;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i] ?? "";
    if (/[A-Za-z0-9]/.test(ch)) {
      compact += ch;
      run = 0;
      if (compact.length === length) {
        if (/[A-Za-z0-9]/.test(text[i + 1] ?? "")) return -1;
        return isValidIban(compact) ? i + 1 : -1;
      }
      continue;
    }
    if (!VALID_SEPARATOR.test(ch) || compact.length === 0) return -1;
    // Newline plus following indent is one break. A second newline still fails.
    if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
      newlines += 1;
      if (ch === "\r") i += 1;
      while (text[i + 1] === " ") i += 1;
    }
    run += 1;
    if (run > VALID_MAX_SEPARATOR_RUN || newlines > 1) return -1;
  }
  return -1;
}

/** Replace valid IBANs (registry length + mod-97, any separator mix). */
export function redactValidIbans(text: string, replacement: string): string {
  if (!text) return text;
  const re = new RegExp(IBAN_START.source, "g");
  let out = "";
  let last = 0;
  let found = re.exec(text);
  while (found) {
    const end = validIbanEnd(text, found.index);
    if (end > 0) {
      out += text.slice(last, found.index) + replacement;
      last = end;
      re.lastIndex = end;
    } else {
      re.lastIndex = found.index + 1;
    }
    found = re.exec(text);
  }
  return out + text.slice(last);
}

/**
 * AI-layer redaction: valid IBANs, then near-IBANs (typos, bad check digits,
 * one character short or long). Bounded, so no ISIN/prose over-redaction.
 */
export function redactIbansForAi(text: string, replacement: string): string {
  return redactIbanCandidates(
    redactValidIbans(text, replacement),
    replacement,
    nearCut,
  );
}

/**
 * Loose compact pattern for logs and Sentry: no checksum, so a mistyped
 * compact IBAN is still removed. Spaced print groups are the near pass's job —
 * a loose spaced pattern over-redacts dates, ISINs and prose, and the AI layer
 * must not use it either. AI redaction is {@link redactIbansForAi}.
 */
const IBAN_COMPACT_LOOSE = /\b[A-Za-z]{2}\d{2}[A-Za-z0-9]{11,30}\b/g;

const REDACTED_ACCOUNT = "[account]";

/**
 * Keys that must never appear as log/Sentry values (booking text, IBAN).
 * Does not match ibanLast4 / ibanMasked / accountLast4.
 */
const BOOKING_PII_KEY_PATTERN =
  /^(iban|ibanfull|fulliban|iban_full|payee|bankpayee|bank_payee|remittance|remittanceinformationunstructured|verwendungszweck|counterpart|bookingtext|booking_text|creditorname|debtorname)$/i;

export function isBookingPiiKey(key: string): boolean {
  return BOOKING_PII_KEY_PATTERN.test(key);
}

/**
 * TradingView alerts post to `/api/webhooks/tradingview/<token>`. The path
 * segment is the only credential, so it must never reach logs or Sentry.
 * Two rules: any segment after `/webhooks/tradingview/` (the route pattern
 * `[token]` stays readable), and a bare 43-character
 * base64url path segment (the token's exact shape, `tradingview-token-shared`).
 */
const TRADINGVIEW_PATH_TOKEN =
  /(\/webhooks\/tradingview\/)(?!\[)[^\s/?#"'`)\]},;]+/gi;
const TOKEN_SHAPED_PATH_SEGMENT = /\/[A-Za-z0-9_-]{43}(?=$|[/?#\s"'`)\]},;])/g;

export function redactTradingViewPathTokens(text: string): string {
  if (!text) return text;
  return text
    .replace(TRADINGVIEW_PATH_TOKEN, "$1[redacted]")
    .replace(TOKEN_SHAPED_PATH_SEGMENT, "/[redacted]");
}

export function redactIbanLikeTokens(text: string): string {
  if (!text) return text;
  // Valid + near first, then compact loose so a mistyped compact IBAN still
  // leaves logs. Spaced typos stay on the near pass (no spaced loose pattern).
  return redactIbansForAi(text, REDACTED_ACCOUNT).replace(
    IBAN_COMPACT_LOOSE,
    REDACTED_ACCOUNT,
  );
}

const REDACTED = "[redacted]";
const MAX_REDACT_DEPTH = 8;

/**
 * Recursively redact booking/IBAN keys and IBAN-like tokens.
 * Keeps nested objects (e.g. holdings.reconcile `users[]`) — unlike the
 * domain-mutation sanitizer, which flattens to scalars.
 */
export function redactBookingPiiTree(
  value: unknown,
  key = "",
  depth = 0,
): unknown {
  if (depth > MAX_REDACT_DEPTH) return "[truncated]";
  if (typeof value === "string") {
    if (key && isBookingPiiKey(key)) return REDACTED;
    return redactIbanLikeTokens(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactBookingPiiTree(item, key, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = isBookingPiiKey(k)
        ? REDACTED
        : redactBookingPiiTree(v, k, depth + 1);
    }
    return out;
  }
  return value;
}

export function redactOpsAuditMetadata(
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!metadata) return {};
  const next = redactBookingPiiTree(metadata);
  if (next && typeof next === "object" && !Array.isArray(next)) {
    return next as Record<string, unknown>;
  }
  return {};
}
