/**
 * Publish-time claim lint for GTM offer display, benefit, and CTA strings.
 * Criteria: L-161 (VAT + bankabruf). Family trial is the seed copy lock.
 * Draft rows may still hold blocked copy. Going live must not.
 */

export const GTM_PUBLISH_COPY_FIELDS = [
  "displayPriceEn",
  "displayPriceDe",
  "benefitLineEn",
  "benefitLineDe",
  "ctaLabelEn",
  "ctaLabelDe",
] as const;

export type GtmPublishCopyField = (typeof GTM_PUBLISH_COPY_FIELDS)[number];

export type GtmPublishCopyFields = Partial<
  Record<GtmPublishCopyField, string | null | undefined>
>;

export type GtmPublishClaimRule = "vat" | "bank" | "family-trial";

export type GtmPublishClaimHit = {
  field: GtmPublishCopyField;
  rule: GtmPublishClaimRule;
};

const WORD = String.raw`(?<![\p{L}\p{N}])`;
const WORD_END = String.raw`(?![\p{L}\p{N}])`;

/** L-161 A — false VAT on offer price / benefit / CTA strings. */
const VAT_PATTERNS: readonly RegExp[] = [
  /inkl\.?\s*MwSt/iu,
  new RegExp(`${WORD}MwSt${WORD_END}`, "iu"),
  /Umsatzsteuer/iu,
  /incl\.?\s*VAT/iu,
  /including\s+VAT/iu,
  /(?:\+|excl\.?)\s*VAT/iu,
  /zzgl\.?\s*MwSt/iu,
  /netto[^.\n]{0,40}?(?:MwSt|Umsatzsteuer|USt\b|VAT|Steuer)/iu,
  new RegExp(`${WORD}(?:TVA|IVA|BTW|moms|VAT)${WORD_END}`, "iu"),
  /ΦΠΑ|НДС/u,
  /USt-?Id(?:Nr)?|VAT-?ID/iu,
  /(?<!\d)19\s*(?:%|Prozent)/iu,
];

/** L-161 B — bankabruf / provider / coverage claims on the same strings. */
const BANK_PATTERNS: readonly RegExp[] = [
  /Bank-?Import/iu,
  /bank\s+import/iu,
  /Import\s+bank\s+data/iu,
  /Bankabruf/iu,
  new RegExp(`${WORD}finAPI${WORD_END}`, "iu"),
  new RegExp(`${WORD}BANKSapi${WORD_END}`, "iu"),
  /(?<!\d)99\s*%/u,
  /(?<!\d)3[.,]500\s*\+/u,
  /(?<!\d)3500(?!\d)/u,
  /3[.,]000\s*Banken/iu,
  /13\s*Ländern/iu,
  /BaFin-lizenziert/iu,
  /we\s+are\s+a\s+bank/iu,
  /wir\s+sind\s+eine\s+Bank/iu,
];

/** Copy lock — Family has no trial. Solo trial stays allowed. */
const FAMILY_TRIAL_PATTERNS: readonly RegExp[] = [
  /Familien-Test/iu,
  /Family\s+trial/iu,
];

const RULES: readonly {
  rule: GtmPublishClaimRule;
  patterns: readonly RegExp[];
}[] = [
  { rule: "vat", patterns: VAT_PATTERNS },
  { rule: "bank", patterns: BANK_PATTERNS },
  { rule: "family-trial", patterns: FAMILY_TRIAL_PATTERNS },
];

function matchesAny(value: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(value));
}

/** First blocked field, or null when the copy can go live. */
export function findGtmPublishClaimViolation(
  fields: GtmPublishCopyFields,
): GtmPublishClaimHit | null {
  for (const field of GTM_PUBLISH_COPY_FIELDS) {
    const value = fields[field]?.trim() ?? "";
    if (!value) continue;
    for (const { rule, patterns } of RULES) {
      if (matchesAny(value, patterns)) return { field, rule };
    }
  }
  return null;
}

const RULE_LABEL: Record<GtmPublishClaimRule, string> = {
  vat: "VAT",
  bank: "bank",
  "family-trial": "Family trial",
};

/** Machine code stored on GtmServiceError. Pipe-separated, no free text from the offer. */
export function formatGtmClaimBlockedError(
  hit: GtmPublishClaimHit,
  slug: string,
): string {
  return `GTM_CLAIM_BLOCKED|${hit.field}|${hit.rule}|${slug}`;
}

/** Operator-facing 400 text. Returns null when the code is some other GTM error. */
export function gtmClaimBlockedPublicMessage(code: string): string | null {
  const key = code.split("|")[0] ?? code;
  if (key !== "GTM_CLAIM_BLOCKED") return null;
  const field = code.split("|")[1] || "copy";
  const rule = code.split("|")[2] as GtmPublishClaimRule;
  const slug = code.split("|")[3] ?? "";
  const label = RULE_LABEL[rule] ?? "claim";
  const where = slug ? `${field} (${slug})` : field;
  return `Cannot publish. Blocked ${label} claim in ${where}.`;
}
