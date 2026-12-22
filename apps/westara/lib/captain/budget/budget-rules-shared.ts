/** Client-safe budget categorization rules — matching + display helpers. */

import {
  composeBankBookingPayee,
  healBankBookingPayee,
  parseBankBookingPayee,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  cashWithdrawalClusterNeedle,
  isCashWithdrawalRuleNeedle,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  normalizePayeeMatchText,
  normalizePayeeNeedle,
} from "@/lib/captain/budget/budget-payee-needle-shared";
import {
  type BudgetRuleConflictBuckets,
  findDuplicateBudgetRules,
  findRuleConflicts,
  normalizeRulePattern,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";

export type { BudgetRuleConflictBuckets };
export {
  findDuplicateBudgetRules,
  findRuleConflicts,
  normalizePayeeMatchText,
  normalizePayeeNeedle,
  normalizeRulePattern,
};

/** How the rule was created. Null/undefined = legacy (pre-source tracking). */
export const BUDGET_RULE_SOURCES = [
  "user",
  "starter",
  "ai_ask",
  "suggestion",
  "import",
  "merken",
] as const;

export type BudgetRuleSource = (typeof BUDGET_RULE_SOURCES)[number];

export function isBudgetRuleSource(value: unknown): value is BudgetRuleSource {
  return (
    typeof value === "string" &&
    (BUDGET_RULE_SOURCES as readonly string[]).includes(value)
  );
}

export type BudgetRuleRow = {
  id: string;
  payeeContains: string;
  amountMin: number | null;
  amountMax: number | null;
  category: string;
  flow: BudgetFlow;
  priority: number;
  lastAppliedAt: string | null;
  createdAt: string;
  /** Optional Actuals title. Empty/null keeps the bank Empfänger. */
  displayPayee?: string | null;
  /**
   * Optional cash account on an older ATM rule. From the repair day the
   * flagged tin receives the deposit, so this may be null.
   */
  destinationAccountId?: string | null;
  /** Darlehensvertrag whose installment this rule files. */
  linkedContractId?: string | null;
  /** Provenance chip; null = legacy row. */
  source?: BudgetRuleSource | null;
};

export type BudgetRuleMatchInput = {
  payee: string;
  amount: number;
  flow: BudgetFlow;
  /** Original bank text when a rule rewrote `payee` for display. */
  bankPayee?: string | null;
};

export type BudgetRuleCandidate = Pick<
  BudgetRuleRow,
  "payeeContains" | "amountMin" | "amountMax" | "category" | "flow"
> & { id?: string };

export type BudgetRuleTestTransaction = {
  id: string;
  date: string;
  payee: string;
  amount: number;
  flow: BudgetFlow;
  category: string;
  bankPayee?: string | null;
};

export const BUDGET_RULE_DEFAULT_PRIORITY = 100;
/** Inbox title clip — display rename must stay scannable. */
export const BUDGET_RULE_DISPLAY_PAYEE_MAX = 40;
export const BUDGET_RULE_PRIORITY_STEP = 10;
/** Full id list for one reorder. Count × step stays inside a 32-bit integer. */
export const BUDGET_RULE_REORDER_MAX = 2000;

export const BUDGET_RULES_PAGE_HREF = "/budget/rules";

/** Amount matching mode when creating/editing a rule. */
export type BudgetRuleAmountMode = "any" | "exact" | "range";

/** Friendly label for a saved rule in lists and toasts. */
export function budgetRuleSummary(
  rule: Pick<BudgetRuleRow, "payeeContains" | "category">,
): string {
  return `“${rule.payeeContains}” → ${rule.category}`;
}

/** Deep-link into Autopilot for a specific rule (scroll/highlight, optional edit). */
export function budgetRulesPageHref(
  ruleId?: string | null,
  options?: { edit?: boolean; focus?: boolean },
): string {
  if (!ruleId) return BUDGET_RULES_PAGE_HREF;
  const params = new URLSearchParams();
  params.set("rule", ruleId);
  if (options?.focus !== false) params.set("focus", "1");
  if (options?.edit) params.set("edit", "1");
  return `${BUDGET_RULES_PAGE_HREF}?${params.toString()}`;
}

/** Derive amount mode from stored min/max bounds. */
export function budgetRuleAmountModeFromBounds(
  amountMin: number | null,
  amountMax: number | null,
): BudgetRuleAmountMode {
  if (amountMin == null && amountMax == null) return "any";
  if (
    amountMin != null &&
    amountMax != null &&
    Math.abs(amountMin - amountMax) < 0.005
  ) {
    return "exact";
  }
  return "range";
}

/** Resolve API bounds from amount mode + optional exact amount / custom range. */
export function budgetRuleAmountBounds(
  mode: BudgetRuleAmountMode,
  options: {
    exactAmount?: number | null;
    amountMin?: number | null;
    amountMax?: number | null;
  } = {},
): { amountMin: number | null; amountMax: number | null } {
  if (mode === "any") return { amountMin: null, amountMax: null };
  if (mode === "exact") {
    const value = options.exactAmount;
    if (value == null || !Number.isFinite(value) || value <= 0) {
      return { amountMin: null, amountMax: null };
    }
    return { amountMin: value, amountMax: value };
  }
  return {
    amountMin: options.amountMin ?? null,
    amountMax: options.amountMax ?? null,
  };
}

export function budgetRuleAmountRangeLabel(
  amountMin: number | null,
  amountMax: number | null,
): string | null {
  if (amountMin == null && amountMax == null) return null;
  if (amountMin != null && amountMax != null) {
    return `${amountMin.toFixed(2)} – ${amountMax.toFixed(2)}\u00a0€`;
  }
  if (amountMin != null) return `from ${amountMin.toFixed(2)}\u00a0€`;
  return `up to ${amountMax?.toFixed(2) ?? "0"}\u00a0€`;
}

export function formatBudgetRuleLastApplied(
  lastAppliedAt: string | null,
  formatLocale?: string,
): string {
  if (!lastAppliedAt) return "Not applied yet";
  const label = formatDateTime(lastAppliedAt, formatLocale);
  return label === "—" ? "Not applied yet" : label;
}

const PAYEE_BANK_TAIL_PATTERN = /\s+(?:MREF|EREF|CRED|IBAN|BIC|PID|NXSID):/i;
const PAYEE_NOISE_TAIL_PATTERN =
  /\s+(?:Beitragsnr\.?|Mitgliedsbeitrag|Quartalsbeitrag|Aenderungen ganz bequem:)\b/i;

/** Legal/entity noise often left in bank descriptions — skip when picking a token. */
const PAYEE_NOISE_TOKENS = new Set([
  "gmbh",
  "ag",
  "se",
  "kg",
  "ug",
  "ltd",
  "inc",
  "llc",
  "mbh",
  "ohg",
  "gbr",
  "co",
  "und",
  "and",
  "the",
  "der",
  "die",
  "das",
  "von",
  "fur",
  "für",
  "eur",
  "sepa",
  "lastschrift",
  "ueberweisung",
  "überweisung",
  "zahlung",
  "//",
]);

/** Strip SEPA / contribution noise so rule suggestions use the counterparty core. */
export function cleanPayeeCore(payee: string): string {
  const trimmed = payee.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  const bankTailIndex = trimmed.search(PAYEE_BANK_TAIL_PATTERN);
  let core =
    bankTailIndex > 0 ? trimmed.slice(0, bankTailIndex).trim() : trimmed;
  const noiseTailIndex = core.search(PAYEE_NOISE_TAIL_PATTERN);
  if (noiseTailIndex > 0) {
    core = core.slice(0, noiseTailIndex).trim();
  }
  return core;
}

function payeeSignificantTokens(core: string): string[] {
  return core
    .split(/[\s,;|/]+/)
    .map((part) => foldEuropeanLetters(part).replace(/[^a-z0-9.+-]/g, ""))
    .filter((part) => {
      if (part.length < 2) return false;
      const lower = part.toLowerCase();
      if (PAYEE_NOISE_TOKENS.has(lower)) return false;
      // Pure 2-letter country-ish tokens are weak needles
      if (part.length === 2 && /^[a-zA-Z]+$/.test(part)) return false;
      return true;
    });
}

function payeeHeadlineForRules(payee: string): string {
  const healed = healBankBookingPayee(payee);
  return healed.title || payee;
}

/**
 * Booking labels that sit in front of a stable id (Abo 123456, Kdnr 2090).
 * Not merchant brands — those stay first-token (`rewe`).
 */
const PAYEE_ID_PREFIXES = new Set([
  "abo",
  "abonnement",
  "rechnung",
  "invoice",
  "rg",
  "nr",
  "no",
  "kdnr",
  "knr",
  "kd",
  "kundenr",
  "kundennummer",
  "vertrag",
  "vertragsnr",
  "beitrag",
  "ref",
  "beleg",
  "mitglied",
]);

const PAYEE_INVOICE_ID_PATTERN =
  /\b(abo|abonnement|rechnung|invoice|rg|nr|no|kdnr|knr|kd|kundenr|kundennummer|vertrag|vertragsnr|beitrag|ref|beleg|mitglied)(?:-?n[ro]\.?)?\s+(\d{4,})\b/i;

/** Distinctive “Abo 123456” / “Kdnr 123456” phrase from Empfänger or memo. */
export function payeeInvoiceStyleNeedle(payee: string): string | null {
  const core = cleanPayeeCore(payee.replace(/\n+/g, " "));
  if (!core) return null;
  const match = PAYEE_INVOICE_ID_PATTERN.exec(core);
  if (!match?.[1] || !match[2]) return null;
  const prefix = match[1].toLowerCase().replace(/-?n[ro]\.?$/i, "");
  if (!PAYEE_ID_PREFIXES.has(prefix)) return null;
  const digits = match[2].slice(0, 8);
  if (digits.length < 4) return null;
  return `${prefix} ${digits}`.slice(0, 64);
}

/** Calm label for analytics and tooltips — strips SEPA tails and truncates. */
export function shortPayeeDisplayLabel(payee: string, maxLen = 28): string {
  const headline = payeeHeadlineForRules(payee);
  const core = cleanPayeeCore(headline) || headline.trim();
  if (!core) return "";
  if (core.length <= maxLen) return core;
  const slice = core.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(" ");
  const shortened = lastSpace > 10 ? slice.slice(0, lastSpace) : slice;
  return `${shortened}…`;
}

/** Extract a stable substring for payee_contains from a bank description. */
export function payeeContainsFromDescription(payee: string): string {
  const cash = cashWithdrawalClusterNeedle(payee);
  if (cash) return cash;

  const invoice = payeeInvoiceStyleNeedle(payee);
  if (invoice) return invoice;

  const core = cleanPayeeCore(payeeHeadlineForRules(payee));
  if (!core) return "";
  const tokens = payeeSignificantTokens(core);
  const preferred =
    tokens.find((part) => part.length >= 3) ??
    tokens[0] ??
    core.split(/[\s,;|]+/).find((part) => part.length >= 2) ??
    core;
  return preferred.slice(0, 64).toLowerCase();
}

/**
 * Calm pattern chips for Merken confirm — id phrase, brand token, two-word brand.
 * Always lowercased; max 3 unique options.
 */
export function payeeContainsSuggestions(payee: string): string[] {
  const cash = cashWithdrawalClusterNeedle(payee);
  if (cash) return [cash];

  const headlineCore = cleanPayeeCore(payeeHeadlineForRules(payee));
  const fullCore = cleanPayeeCore(payee.replace(/\n+/g, " "));
  const brandTokens = payeeSignificantTokens(headlineCore || fullCore);
  const suggestions: string[] = [];
  const push = (value: string) => {
    const next = normalizePayeeNeedle(value);
    if (next.length < 2) return;
    if (!suggestions.includes(next)) suggestions.push(next);
  };

  const primary = payeeContainsFromDescription(payee);
  if (primary) push(primary);

  const brand =
    brandTokens.find((part) => part.length >= 3) ?? brandTokens[0] ?? "";
  if (brand) push(brand.toLowerCase());

  if (brandTokens.length >= 2) {
    push(`${brandTokens[0]} ${brandTokens[1]}`.slice(0, 64));
  }

  const full = (headlineCore || fullCore).toLowerCase().slice(0, 48);
  if (full.length >= 3 && full.length <= 40) push(full);

  return suggestions.slice(0, 3);
}

export function payeeMatchesRule(
  payee: string,
  payeeContains: string,
): boolean {
  const needle = normalizePayeeNeedle(payeeContains);
  if (needle.length < 2) return false;
  if (isCashWithdrawalRuleNeedle(needle)) {
    return cashWithdrawalClusterNeedle(payee) === needle;
  }
  return normalizePayeeMatchText(payee).includes(needle);
}

/**
 * Haystack for rule matching. Frozen bank text keeps a hit after a display
 * rename. The inbox title stays in the haystack too: a card import freezes
 * the acquirer on `bankPayee` and puts the shop (golf, cafe) on `payee`.
 */
export function budgetRuleMatchPayee(input: {
  payee: string;
  bankPayee?: string | null;
}): string {
  const display = input.payee?.trim() ?? "";
  const original = input.bankPayee?.trim() ?? "";
  if (!original) return display;
  if (!display || original === display) return original;
  return `${display}\n${original}`;
}

/** Persistable Anzeige-als label — collapsed whitespace, max 40. Empty → null. */
export function normalizeBudgetRuleDisplayPayee(
  value: string | null | undefined,
): string | null {
  if (value == null) return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  return trimmed.slice(0, BUDGET_RULE_DISPLAY_PAYEE_MAX);
}

/** Replace the counterpart title; keep remittance memo. */
export function rewriteBankPayeeTitle(
  sourcePayee: string,
  displayTitle: string,
): string {
  const parsed = parseBankBookingPayee(sourcePayee);
  return composeBankBookingPayee(displayTitle, parsed.memo);
}

/**
 * Apply optional display rename without double-writing.
 * Frozen `bankPayee` is the match identity; `payee` is the inbox title.
 */
export function applyBudgetRuleDisplayPayee(
  currentPayee: string,
  bankPayee: string | null | undefined,
  displayPayee: string | null | undefined,
): { payee: string; bankPayee: string | null } {
  const label = normalizeBudgetRuleDisplayPayee(displayPayee);
  const frozenBank = bankPayee?.trim() ? bankPayee.trim() : null;
  if (!label) {
    return { payee: currentPayee, bankPayee: frozenBank };
  }
  const source = frozenBank || currentPayee;
  const next = rewriteBankPayeeTitle(source, label);
  if (next === currentPayee) {
    return { payee: currentPayee, bankPayee: frozenBank };
  }
  return {
    payee: next,
    bankPayee: frozenBank || currentPayee,
  };
}

export function budgetRuleDisplayPayeePreview(
  sourcePayee: string,
  displayPayee: string | null | undefined,
): { before: string; after: string } | null {
  const label = normalizeBudgetRuleDisplayPayee(displayPayee);
  if (!label) return null;
  const before =
    parseBankBookingPayee(sourcePayee).title.trim() || sourcePayee.trim();
  if (!before) return { before: label, after: label };
  return { before, after: label };
}

/** True when any saved Regel needle hits this booking text. */
export function payeeMatchesAnyRuleNeedle(
  payee: string,
  needles: Iterable<string>,
): boolean {
  for (const needle of needles) {
    if (payeeMatchesRule(payee, needle)) return true;
  }
  return false;
}

export function amountMatchesRule(
  amount: number,
  amountMin: number | null,
  amountMax: number | null,
): boolean {
  const value = Math.abs(amount);
  if (!Number.isFinite(value) || value <= 0) return false;
  if (amountMin != null && value < amountMin - 0.01) return false;
  if (amountMax != null && value > amountMax + 0.01) return false;
  return true;
}

type RuleNeedleInfo = {
  payeeContains: string;
  createdAt: string;
  /** {@link normalizePayeeNeedle} of the pattern — what matching looks for. */
  needle: string;
  cash: boolean;
  /** {@link normalizeRulePattern} length — a sort key. */
  patternLength: number;
  createdMs: number;
};

const ruleNeedleCache = new WeakMap<object, RuleNeedleInfo>();

/**
 * Normalised needle and sort keys of one rule, kept per rule object. Matching
 * a booking list against every rule otherwise normalises each pattern once
 * per booking. Re-derived when the pattern or creation time changed, so a
 * rule edited in place never matches on a stale needle.
 */
function ruleNeedleInfo(rule: {
  payeeContains: string;
  createdAt?: string;
}): RuleNeedleInfo {
  const createdAt = rule.createdAt ?? "";
  const cached = ruleNeedleCache.get(rule);
  if (
    cached &&
    cached.payeeContains === rule.payeeContains &&
    cached.createdAt === createdAt
  ) {
    return cached;
  }
  const needle = normalizePayeeNeedle(rule.payeeContains);
  const info: RuleNeedleInfo = {
    payeeContains: rule.payeeContains,
    createdAt,
    needle,
    cash: isCashWithdrawalRuleNeedle(needle),
    patternLength: normalizeRulePattern(rule.payeeContains).length,
    createdMs: new Date(createdAt).getTime(),
  };
  ruleNeedleCache.set(rule, info);
  return info;
}

/** One booking's match text, normalised once for many rules. */
export type BudgetRuleMatchSubject = {
  flow: BudgetFlow;
  amount: number;
  /** {@link normalizePayeeMatchText} of {@link budgetRuleMatchPayee}. */
  text: string;
  /** ATM purpose token of the haystack; worked out on first use. */
  cashNeedle: () => string | null;
};

export function prepareBudgetRuleMatchInput(
  input: BudgetRuleMatchInput,
): BudgetRuleMatchSubject {
  const haystack = budgetRuleMatchPayee(input);
  let cashNeedle: string | null | undefined;
  return {
    flow: input.flow,
    amount: input.amount,
    text: normalizePayeeMatchText(haystack),
    cashNeedle: () => {
      if (cashNeedle === undefined) {
        cashNeedle = cashWithdrawalClusterNeedle(haystack);
      }
      return cashNeedle;
    },
  };
}

/** {@link ruleMatchesTransaction} for a booking already prepared once. */
export function ruleMatchesPreparedInput(
  rule: BudgetRuleCandidate,
  subject: BudgetRuleMatchSubject,
): boolean {
  if (rule.flow !== subject.flow) return false;
  const { needle, cash } = ruleNeedleInfo(rule);
  if (needle.length < 2) return false;
  const payeeHit = cash
    ? subject.cashNeedle() === needle
    : subject.text.includes(needle);
  if (!payeeHit) return false;
  return amountMatchesRule(subject.amount, rule.amountMin, rule.amountMax);
}

export function ruleMatchesTransaction(
  rule: BudgetRuleCandidate,
  input: BudgetRuleMatchInput,
): boolean {
  return ruleMatchesPreparedInput(rule, prepareBudgetRuleMatchInput(input));
}

/**
 * First matching rule of a list already in match order
 * ({@link sortBudgetRulesByPriority}). Sort once, then call per booking.
 */
export function findMatchingBudgetRuleInOrder<R extends BudgetRuleCandidate>(
  ordered: readonly R[],
  subject: BudgetRuleMatchSubject,
): R | null {
  for (const rule of ordered) {
    if (ruleMatchesPreparedInput(rule, subject)) return rule;
  }
  return null;
}

export function findMatchingBudgetRule(
  rules: BudgetRuleRow[],
  input: BudgetRuleMatchInput,
): BudgetRuleRow | null {
  return findMatchingBudgetRuleInOrder(
    sortBudgetRulesByPriority(rules),
    prepareBudgetRuleMatchInput(input),
  );
}

function ruleHasAmountBand(
  rule: Pick<BudgetRuleRow, "amountMin" | "amountMax">,
): boolean {
  return rule.amountMin != null || rule.amountMax != null;
}

/** Order before ①: higher priority, then newer. Kept for the one-time preview. */
export function compareBudgetRulesByRecency(
  a: BudgetRuleRow,
  b: BudgetRuleRow,
): number {
  return (
    b.priority - a.priority ||
    ruleNeedleInfo(b).createdMs - ruleNeedleInfo(a).createdMs
  );
}

/**
 * D2: priority, then any amount band, then longer normalised needle,
 * then longer raw needle, then older, then id.
 * Legal-form tails tie after normalisation ("rewe" / "rewe gmbh") while
 * matching still requires the stored needle, so the longer raw needle is narrower.
 * Account constraint is P2 and is not a step here.
 */
export function compareBudgetRulesBySpecificity(
  a: BudgetRuleRow,
  b: BudgetRuleRow,
): number {
  if (b.priority !== a.priority) return b.priority - a.priority;
  const aAmount = ruleHasAmountBand(a);
  const bAmount = ruleHasAmountBand(b);
  if (aAmount !== bAmount) return aAmount ? -1 : 1;
  const aKeys = ruleNeedleInfo(a);
  const bKeys = ruleNeedleInfo(b);
  const lengthGap = bKeys.patternLength - aKeys.patternLength;
  if (lengthGap !== 0) return lengthGap;
  const rawGap = bKeys.needle.length - aKeys.needle.length;
  if (rawGap !== 0) return rawGap;
  const created = aKeys.createdMs - bKeys.createdMs;
  if (created !== 0) return created;
  return a.id.localeCompare(b.id);
}

export function sortBudgetRulesByPriority<R extends BudgetRuleRow>(
  rules: readonly R[],
): R[] {
  return [...rules].sort(compareBudgetRulesBySpecificity);
}

/** Most recently applied rules first — for Grok household context. */
export function sortBudgetRulesByLastApplied(
  rules: BudgetRuleRow[],
): BudgetRuleRow[] {
  return [...rules]
    .filter((rule) => rule.lastAppliedAt)
    .sort(
      (a, b) =>
        new Date(b.lastAppliedAt ?? 0).getTime() -
        new Date(a.lastAppliedAt ?? 0).getTime(),
    );
}

/** Month vs year window when applying a rule to existing Actuals. */
export type BudgetRuleApplyPeriodScope = "month" | "year";

/** Inclusive YYYY-MM-DD range for a booking’s month or calendar year. */
export function budgetRuleApplyDateRange(
  scope: BudgetRuleApplyPeriodScope,
  year: number,
  month: number,
): { fromDate: string; toDate: string } {
  const y = String(year).padStart(4, "0");
  if (scope === "year") {
    return { fromDate: `${y}-01-01`, toDate: `${y}-12-31` };
  }
  const clampedMonth = Math.min(12, Math.max(1, Math.trunc(month)));
  const m = String(clampedMonth).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, clampedMonth, 0)).getUTCDate();
  return {
    fromDate: `${y}-${m}-01`,
    toDate: `${y}-${m}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function filterTransactionsByApplyDateRange<T extends { date: string }>(
  transactions: readonly T[],
  range: { fromDate: string; toDate: string } | null | undefined,
): T[] {
  if (!range) return [...transactions];
  const { fromDate, toDate } = range;
  return transactions.filter((row) => {
    const date = row.date.slice(0, 10);
    return date >= fromDate && date <= toDate;
  });
}

function findCoveringRuleIgnoringAmount(
  rules: BudgetRuleRow[],
  payee: string,
  flow: BudgetFlow,
): BudgetRuleRow | null {
  const sorted = sortBudgetRulesByPriority([...rules]);
  for (const rule of sorted) {
    if (rule.flow !== flow) continue;
    if (payeeMatchesRule(payee, rule.payeeContains)) return rule;
  }
  return null;
}

function parsedMerkenAmount(amount: number | null | undefined): number | null {
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return null;
  return amount;
}

/** Coverage + overlap for Ist-bearbeiten Merken (inferred, not a stored apply). */
export function resolveBudgetMerkenCoverage(input: {
  rules: readonly BudgetRuleRow[];
  payee: string;
  amount: number | null;
  flow: BudgetFlow;
  category: string;
  candidatePattern: string;
}): {
  covering: BudgetRuleRow | null;
  coveringAgrees: boolean;
  overlaps: BudgetRuleRow[];
  /** Same flow + same needle — use this rule, do not create another. */
  exactMatch: BudgetRuleRow | null;
  /** Exact needle also matches this payee/amount/flow (safe to retarget the line). */
  exactMatchApplies: boolean;
} {
  const list = [...input.rules];
  const amount = parsedMerkenAmount(input.amount);
  const covering = amount
    ? findMatchingBudgetRule(list, {
        payee: input.payee,
        amount,
        flow: input.flow,
      })
    : findCoveringRuleIgnoringAmount(list, input.payee, input.flow);
  const coveringAgrees = Boolean(
    covering &&
      covering.category === input.category &&
      covering.flow === input.flow,
  );
  const overlaps = findDuplicateBudgetRules(list, {
    payeeContains: input.candidatePattern,
    category: input.category,
    flow: input.flow,
    amountMin: null,
    amountMax: null,
  });
  const needle = normalizePayeeNeedle(input.candidatePattern);
  const exactMatch =
    needle.length > 0
      ? (sortBudgetRulesByPriority(list).find(
          (rule) =>
            rule.flow === input.flow &&
            normalizePayeeNeedle(rule.payeeContains) === needle,
        ) ?? null)
      : null;
  const exactMatchApplies = Boolean(
    exactMatch &&
      (amount
        ? ruleMatchesTransaction(exactMatch, {
            payee: input.payee,
            amount,
            flow: input.flow,
          })
        : exactMatch.flow === input.flow &&
          payeeMatchesRule(input.payee, exactMatch.payeeContains)),
  );
  return { covering, coveringAgrees, overlaps, exactMatch, exactMatchApplies };
}

export function duplicateBudgetRuleMessage(
  duplicates: BudgetRuleRow[],
): string | null {
  if (duplicates.length === 0) return null;
  const first = duplicates[0];
  if (!first) return null;
  if (duplicates.length === 1) {
    return `You already have a similar rule for “${first.payeeContains}” → ${first.category}.`;
  }
  return `You already have ${duplicates.length} similar rules — check priority order below.`;
}

export function applyBudgetRulesToCategory<
  T extends {
    payee: string;
    amount: number;
    flow: BudgetFlow;
    category: string;
  },
>(rules: BudgetRuleRow[], row: T): T {
  const match = findMatchingBudgetRule(rules, {
    payee: row.payee,
    amount: row.amount,
    flow: row.flow,
  });
  if (!match) return row;
  return {
    ...row,
    category: match.category,
    flow: match.flow,
  };
}

/**
 * Saved payee rule on one imported booking (CSV, AIS, or a manual create).
 * Matches the frozen bank payee, then renames the inbox title.
 * `ruleId` is null when the row is unchanged.
 */
export function applyBudgetRuleToImportRow<
  T extends {
    payee?: string | null;
    bankPayee?: string | null;
    amount: number;
    flow: BudgetFlow;
    category: string;
  },
>(rules: BudgetRuleRow[], row: T): { row: T; ruleId: string | null } {
  const match = findMatchingBudgetRule(rules, {
    payee: row.payee ?? "",
    amount: row.amount,
    flow: row.flow,
    bankPayee: row.bankPayee,
  });
  if (!match) return { row, ruleId: null };
  const renamed = applyBudgetRuleDisplayPayee(
    row.payee ?? "",
    row.bankPayee,
    match.displayPayee,
  );
  return {
    row: {
      ...row,
      category: match.category,
      flow: match.flow,
      payee: renamed.payee,
      bankPayee: renamed.bankPayee,
    },
    ruleId: match.id,
  };
}

export function findTransactionsMatchingRule(
  rule: BudgetRuleCandidate,
  transactions: BudgetRuleTestTransaction[],
  limit = 15,
): BudgetRuleTestTransaction[] {
  const matches = transactions.filter((tx) => ruleMatchesTransaction(rule, tx));
  // Bookings not yet in the rule's category first: they are what the detail
  // asks about, and the row counts them across all time, so an old one must
  // not fall outside the limit. Then most recent first.
  matches.sort((a, b) => {
    const aOpen = a.category !== rule.category ? 0 : 1;
    const bOpen = b.category !== rule.category ? 0 : 1;
    return aOpen - bOpen || b.date.localeCompare(a.date);
  });
  return matches.slice(0, limit);
}

export function prioritiesForReorder(
  orderedIds: string[],
  step = BUDGET_RULE_PRIORITY_STEP,
): Map<string, number> {
  const map = new Map<string, number>();
  let priority = orderedIds.length * step;
  for (const id of orderedIds) {
    map.set(id, priority);
    priority -= step;
  }
  return map;
}
