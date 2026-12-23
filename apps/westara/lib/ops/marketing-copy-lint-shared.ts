/**
 * Canonical marketing copy kill-test (`feature-canon.md` + `bot-instructions.md`
 * + L-161 GTM claim lint).
 *
 * Pure, zero-dependency, client + server safe. Evaluates social drafts,
 * YouTube/LinkedIn titles, and Notizen drafts before scheduling in Postiz.
 */

import { findGtmPublishClaimViolation } from "@captain/billing-shared/gtm-claim-lint-shared";

export const COPY_LINT_SURFACES = [
  { id: "social_post", label: "X / Social post" },
  { id: "public_title", label: "Off-site title (YT / LI / OG)" },
  { id: "notes_email", label: "Notizen / newsletter" },
] as const;

export type CopyLintSurface = (typeof COPY_LINT_SURFACES)[number]["id"];

export type CopyLintSeverity = "block" | "warn";

export type CopyLintFinding = {
  ruleId: string;
  severity: CopyLintSeverity;
  label: string;
  match: string;
  fix: string;
};

export type CopyLintOptions = {
  surface: CopyLintSurface;
  /** True only once finAPI live replaces sandbox in production. */
  liveBankSyncPublic?: boolean;
  /** True only once Bitcoin pay is live for subscriptions. */
  btcPayPublic?: boolean;
};

export type CopyLintResult = {
  status: "empty" | "pass" | "warn" | "block";
  blockCount: number;
  warnCount: number;
  findings: CopyLintFinding[];
};

type PatternRule = {
  ruleId: string;
  severity: CopyLintSeverity;
  label: string;
  patterns: readonly RegExp[];
  fix: string;
  /** Skip this rule when condition returns false. */
  activeWhen?: (opts: CopyLintOptions) => boolean;
};

const WORD = String.raw`(?<![\p{L}\p{N}])`;
const WORD_END = String.raw`(?![\p{L}\p{N}])`;

const PATTERN_RULES: readonly PatternRule[] = [
  {
    ruleId: "advice",
    severity: "block",
    label: "Investment advice / return claim",
    patterns: [
      /\b(?:buy|sell|hold)\s+(?:now|this|today|shares|stock|btc|etf)\b/iu,
      /\b(?:safe\s+yield|beat\s+the\s+market|guaranteed\s+returns?|passive\s+income\s+guaranteed)\b/iu,
      /\b(?:Anlageberatung|Vermögensberatung|Robo-?Advisor|Kaufempfehlung|Renditegarantie|sichere\s+Rendite)\b/iu,
      /\bstock[- ]picking\s+AI\b/iu,
    ],
    fix: "Westara is software that shows numbers already on screen: delete advice or return language.",
  },
  {
    ruleId: "bank-claim",
    severity: "block",
    label: "Bank or deposit-insurance claim",
    patterns: [
      /\b(?:we\s+are\s+a\s+bank|wir\s+sind\s+eine\s+Bank|Einlagensicherung|BaFin-lizenziert)\b/iu,
    ],
    fix: "Say “software console, not a bank”. finAPI is BaFin-supervised, not Westara.",
  },
  {
    ruleId: "bank-sync-gated",
    severity: "block",
    label: "Live bank sync (launch-gated)",
    activeWhen: (opts) => opts.liveBankSyncPublic !== true,
    patterns: [
      /\b(?:connect\s+your\s+bank\s+today|verbinde\s+deine\s+Bank\s+heute|Live\s+bank\s+sync\s*✓)\b/iu,
      /\b(?:Bankabruf|Bank-?Import|bank\s+import)\b/iu,
      new RegExp(`${WORD}(?:finAPI|BANKSapi)${WORD_END}`, "iu"),
      /(?<!\d)3[.,]?500\s*\+/u,
    ],
    fix: "finAPI is still on sandbox: lead with CSV/CAMT file import or say live bank sync is coming at launch.",
  },
  {
    ruleId: "btc-pay-gated",
    severity: "block",
    label: "Bitcoin payment (in progress)",
    activeWhen: (opts) => opts.btcPayPublic !== true,
    patterns: [
      /\b(?:pay\s+with\s+bitcoin|mit\s+Bitcoin\s+bezahlen|Bitcoin[- ]Zahlung)\b/iu,
    ],
    fix: "Paying with Bitcoin is still in progress: omit from external campaigns.",
  },
  {
    ruleId: "vat",
    severity: "block",
    label: "VAT / MwSt claim (§ 19 UStG)",
    patterns: [
      /inkl\.?\s*MwSt|zzgl\.?\s*MwSt|Umsatzsteuer|incl\.?\s*VAT|including\s+VAT|excl\.?\s*VAT/iu,
      new RegExp(`${WORD}(?:MwSt|VAT)${WORD_END}`, "iu"),
      /(?<!\d)19\s*(?:%|Prozent)/iu,
    ],
    fix: "No VAT is charged under § 19 UStG: remove VAT/MwSt wording.",
  },
  {
    ruleId: "family-trial",
    severity: "block",
    label: "Family trial claim",
    patterns: [/\b(?:Family\s+(?:free\s+)?trial|Familien-?Test)\b/iu],
    fix: "Only Solo has the 34-day trial. Family is a paid upgrade with no trial.",
  },
  {
    ruleId: "privacy-overclaim",
    severity: "block",
    label: "Privacy overclaim",
    patterns: [
      /\b(?:never\s+leaves\s+Germany|never\s+leaves\s+the\s+EU|verlässt\s+nie\s+Deutschland|verlässt\s+nie\s+die\s+EU)\b/iu,
      /\b(?:zero[- ]knowledge|Zero-Knowledge)\b/iu,
      /\b(?:staff\s+cannot\s+read\s+(?:cloud\s+)?books|your\s+books\s+stay\s+in\s+Frankfurt)\b/iu,
      /\b(?:data\s+never\s+leaves\s+the\s+house)\b/iu,
    ],
    fix: "Drop the storage and staff-access claim. EU hosting and encryption claims are on hold (C-02). Say what the user controls instead, for example export and delete.",
  },
  {
    ruleId: "self-host-overclaim",
    severity: "block",
    label: "Self-host / Start9 overclaim",
    patterns: [
      /\b(?:one[- ]click\s+Start9|Start9\s+Marketplace)\b/iu,
      /\b(?:air[- ]gap(?:ped)?\s+(?:open\s+banking|Westara)|banks\s+sync\s+without\s+internet|license[- ]by[- ]email)\b/iu,
    ],
    fix: "Say “Self-host with Docker or from source today; Start9 Marketplace package in progress.”",
  },
  {
    ruleId: "ai-overclaim",
    severity: "block",
    label: "AI vendor name or unlimited AI",
    patterns: [
      new RegExp(
        `${WORD}(?:xAI|Grok|OpenAI|ChatGPT|Anthropic|Claude)${WORD_END}`,
        "iu",
      ),
      /\b(?:unlimited\s+(?:Family\s+)?AI|unbegrenzte\s+KI)\b/iu,
    ],
    fix: "Never name the AI vendor in external copy. Family AI is 300 credits/month shared, not unlimited.",
  },
  {
    ruleId: "kakeibo-overclaim",
    severity: "block",
    label: "Kakeibo product name or unverified savings",
    patterns: [
      /\b(?:Digital\s+Kakeibo|Westara\s+ist\s+Kakeibo)\b/iu,
      /\b(?:cuts?\s+spending\s+\d+\s*%|spare\s+\d+\s*€\s+im\s+Monat)\b/iu,
    ],
    fix: "Kakeibo is a pillar-3 story, not a product name. Never claim unmeasured savings percentages.",
  },
  {
    ruleId: "pii-leak",
    severity: "block",
    label: "Possible IBAN or personal email",
    patterns: [
      /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,6}\b/u,
      /\b[a-z0-9._%+-]+@(?!westara\.io\b)[a-z0-9.-]+\.[a-z]{2,}\b/iu,
    ],
    fix: "Remove real IBANs and personal emails: demo figures only.",
  },
  {
    ruleId: "lonely-hashtag",
    severity: "warn",
    label: "Bare #westara hashtag",
    patterns: [/#westara(?![a-z0-9_-])/iu],
    fix: "Avoid lonely #westara (collides with the US jewelry brand); use software/fintech DACH tags instead.",
  },
  {
    ruleId: "hype-voice",
    severity: "warn",
    label: "Hype / finfluencer tone",
    patterns: [
      /🚀/u,
      /\b(?:gm\s+bulls|10x\s+your|unlock\s+your\s+wealth\s+journey|only\s+\d+\s+(?:spots|licen[cs]es)\s+left|Lambo)\b/iu,
    ],
    fix: "Keep the voice specific, factual and adult: numbers first, no hustle or fake urgency.",
  },
];

const DISAMBIGUATED_ENTITY =
  /\b(?:westara\s+(?:software|cloud|deutschland|germany|saas)|westara\.io|saas|software|portfolio|vermögen|wealth|haushaltsbuch)\b/iu;

/**
 * Evaluate a marketing copy draft against Westara's claims canon & kill test.
 */
export function lintMarketingCopy(
  rawText: string,
  options: CopyLintOptions,
): CopyLintResult {
  const text = rawText.trim();
  if (!text) {
    return { status: "empty", blockCount: 0, warnCount: 0, findings: [] };
  }

  const findings: CopyLintFinding[] = [];
  const seenRules = new Set<string>();

  for (const rule of PATTERN_RULES) {
    if (rule.activeWhen && !rule.activeWhen(options)) continue;
    for (const pattern of rule.patterns) {
      const hit = pattern.exec(text);
      if (hit?.[0]) {
        seenRules.add(rule.ruleId);
        findings.push({
          ruleId: rule.ruleId,
          severity: rule.severity,
          label: rule.label,
          match: hit[0].slice(0, 48),
          fix: rule.fix,
        });
        break;
      }
    }
  }

  // Also run the canonical GTM offer lint as a safety net for VAT/bank/family-trial.
  const gtmHit = findGtmPublishClaimViolation({ benefitLineEn: text });
  if (gtmHit) {
    const mappedRule =
      gtmHit.rule === "bank"
        ? "bank-sync-gated"
        : gtmHit.rule === "vat"
          ? "vat"
          : "family-trial";
    const skipBank =
      mappedRule === "bank-sync-gated" && options.liveBankSyncPublic === true;
    if (!skipBank && !seenRules.has(mappedRule)) {
      seenRules.add(mappedRule);
      findings.push({
        ruleId: mappedRule,
        severity: "block",
        label: `Blocked ${gtmHit.rule} claim (L-161)`,
        match: gtmHit.rule,
        fix: "Remove blocked VAT, gated bank-sync, or Family-trial wording before publishing.",
      });
    }
  }

  // Off-site title disambiguation rule (concept §2): never bare "Westara".
  if (
    options.surface === "public_title" &&
    /\bwestara\b/iu.test(text) &&
    !DISAMBIGUATED_ENTITY.test(text)
  ) {
    findings.push({
      ruleId: "bare-name-title",
      severity: "warn",
      label: "Bare “Westara” in off-site title",
      match: "Westara",
      fix: "Pair with “Westara Software” or “SaaS / Portfolio / Deutschland” to avoid fashion-brand collisions.",
    });
  }

  // Missing UTM warning when linking to westara.io in social/email drafts.
  if (
    options.surface !== "public_title" &&
    /https?:\/\/(?:www\.)?westara\.io\b/iu.test(text) &&
    !/utm_source=/iu.test(text)
  ) {
    findings.push({
      ruleId: "missing-utm",
      severity: "warn",
      label: "westara.io link without UTM tags",
      match: "westara.io",
      fix: "Use the UTM link builder so /ops/funnel attributes sign-ups to channel and pillar.",
    });
  }

  // Notes newsletter amount guard (no euro figures / account balances).
  if (
    options.surface === "notes_email" &&
    /(?:€\s?\d|\d[\d.,]*\s?€|\bEUR\s?\d)/iu.test(text)
  ) {
    findings.push({
      ruleId: "notes-amount",
      severity: "warn",
      label: "Currency amount in Notizen draft",
      match: "€ / EUR",
      fix: "Keep Notizen focused on product news and education: amounts are blocked on live send.",
    });
  }

  const blockCount = findings.filter((f) => f.severity === "block").length;
  const warnCount = findings.filter((f) => f.severity === "warn").length;
  const status = blockCount > 0 ? "block" : warnCount > 0 ? "warn" : "pass";

  return { status, blockCount, warnCount, findings };
}
