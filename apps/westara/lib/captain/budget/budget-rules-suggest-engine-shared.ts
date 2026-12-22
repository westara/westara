/**
 * Gap-first Autopilot rule proposals.
 *
 * Cluster uncovered bookings, score how many new lines a rule would catch,
 * and refuse needles that duplicate or steal from existing rules.
 */

import {
  bankBookingCategorizeText,
  bankBookingHeadline,
  budgetSuggestExampleLabels,
  healBankBookingPayee,
  isPaymentRailName,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  BUDGET_RULE_CASH_WITHDRAWAL_PRIORITY,
  CASH_WITHDRAWAL_SPENDING_CATEGORY,
  cashWithdrawalClusterNeedle,
  isCashWithdrawalRuleNeedle,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  type BudgetFlow,
  isAllowedBudgetCategory,
  normalizeBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetCustomCategory } from "@/lib/captain/budget/budget-custom-categories-shared";
import { settlementClusterNeedle } from "@/lib/captain/budget/budget-internal-transfer-shared";
import {
  dedupeBudgetRuleSuggestionsByNeedleFlow,
  isSuggestCandidateBlockedByConflicts,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import {
  type BudgetRuleCandidate,
  type BudgetRuleMatchInput,
  type BudgetRuleRow,
  cleanPayeeCore,
  findDuplicateBudgetRules,
  findMatchingBudgetRule,
  normalizePayeeMatchText,
  payeeContainsFromDescription,
  payeeContainsSuggestions,
  ruleMatchesTransaction,
} from "@/lib/captain/budget/budget-rules-shared";

/** Input row for clustering — works for ledger rows and import batches. */
export type BudgetRuleSuggestTransaction = {
  id?: string;
  payee: string;
  amount: number;
  flow: BudgetFlow;
  category: string;
  /** Frozen original bank text when Anzeige-als rewrote `payee`. */
  bankPayee?: string | null;
  date?: string;
  /** Host account, so a cash-tin picker can hide the Giro the slip is on. */
  accountId?: string | null;
};

export type BudgetRuleSuggestAmountBand = {
  min?: number;
  max?: number;
};

export type BudgetRuleSuggestCluster = {
  id: string;
  corePayee: string;
  suggestedNeedle: string;
  flow: BudgetFlow;
  amountBand?: BudgetRuleSuggestAmountBand;
  count: number;
  totalAmount: number;
  dominantCategory: string;
  /** 0–1 share of txs in the dominant category. */
  categoryConsistency: number;
  alreadyCovered: boolean;
  /** Distinct YYYY-MM-DD values; missing dates count as unique. */
  distinctDateCount: number;
  exampleTransactions: Array<{
    payee: string;
    amount: number;
    category?: string;
  }>;
  /** Accounts the clustered slips are already on. */
  hostAccountIds: string[];
};

export type BudgetRuleSuggestionAction = "create" | "update" | "skip";
export type BudgetRuleSuggestionConfidence = "high" | "medium" | "low";

export type BudgetRuleSuggestion = {
  action: BudgetRuleSuggestionAction;
  payeeContains: string;
  amountMin?: number | null;
  amountMax?: number | null;
  category: string;
  flow: BudgetFlow;
  priority?: number;
  rationale: string;
  /** Uncovered lines this rule would newly catch (not total substring hits). */
  matchPreviewCount: number;
  confidence: BudgetRuleSuggestionConfidence;
  existingRuleId?: string;
  clusterId: string;
  /** Short payee samples for the review sheet (not used for matching). */
  examplePayees?: string[];
  /** ATM purpose token. The sheet offers spending or a cash-account transfer. */
  cashWithdrawal?: boolean;
  /** Giro accounts already on these slips. */
  hostAccountIds?: string[];
  /**
   * "grok" when the model wrote this row (incl. its rationale) — the review
   * sheet then shows the KI chip (AI Act Art. 50). Absent for local P0 rows.
   */
  origin?: "grok";
};

export type BudgetRuleSuggestPreviewTx = {
  payee: string;
  amount: number;
  flow: BudgetFlow;
  category: string;
  bankPayee?: string | null;
};

export const BUDGET_RULE_SUGGEST_PREVIEW_MAX = 400;
export const BUDGET_RULE_SUGGEST_HISTORY_TX_CAP = 1500;
export const BUDGET_RULE_SUGGEST_MAX = 8;
export const BUDGET_RULE_SUGGEST_MIN_COUNT = 2;
export const BUDGET_RULE_SUGGEST_MIN_CONSISTENCY = 0.9;
export const BUDGET_RULE_SUGGEST_MIN_NEEDLE_SCORE = 0.35;
export const BUDGET_RULE_SUGGEST_MIN_NEW_HITS = 2;
export const BUDGET_RULE_SUGGEST_MIN_DISTINCT_DATES = 2;

const AMOUNT_BAND_CATEGORIES = new Set([
  "Rent",
  "Insurance",
  "Utilities",
  "Debt Repayment",
  "Subscriptions",
  "Salary — Full-time",
  "Salary — Part-time",
  "Childcare & School",
  "Government Benefits",
]);

const WEAK_SUGGEST_CATEGORIES = new Set([
  "Other",
  "Miscellaneous",
  "Other Income",
]);

const GENERIC_NEEDLES = new Set([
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
  "visa",
  "mastercard",
  "paypal",
  "kartenzahlung",
  "pos",
  "ec",
  "giro",
  "konto",
  "bank",
  "filiale",
  "online",
  "ref",
  "mref",
  "eref",
  "iban",
  "bic",
  "abo",
  "abonnement",
  "rechnung",
  "invoice",
  "sagt",
  "danke",
  "europe",
  "europa",
]);

export function resolveAcceptableRuleCategory(
  category: string,
  flow: BudgetFlow,
  custom: readonly BudgetCustomCategory[] = [],
): string | null {
  const normalized = normalizeBudgetCategory(category.trim(), flow);
  if (!normalized) return null;
  if (!isAllowedBudgetCategory(normalized, flow, custom)) return null;
  return normalized;
}

export function filterSuggestionsWithAcceptableCategories(
  suggestions: readonly BudgetRuleSuggestion[],
  custom: readonly BudgetCustomCategory[] = [],
): BudgetRuleSuggestion[] {
  return suggestions.flatMap((s) => {
    const category = resolveAcceptableRuleCategory(s.category, s.flow, custom);
    if (!category) return [];
    if (category === s.category) return [s];
    return [{ ...s, category }];
  });
}

export function capTransactionsForSuggest<
  T extends { date?: string; amount: number },
>(transactions: readonly T[], max = BUDGET_RULE_SUGGEST_HISTORY_TX_CAP): T[] {
  if (transactions.length <= max) return [...transactions];
  const sorted = [...transactions].sort((a, b) => {
    const da = a.date ?? "";
    const db = b.date ?? "";
    if (da !== db) return db.localeCompare(da);
    return Math.abs(b.amount) - Math.abs(a.amount);
  });
  return sorted.slice(0, max);
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function scoreNeedleSpecificity(needle: string): number {
  const raw = normalizePayeeMatchText(needle);
  if (!raw) return 0;
  if (raw.length < 2) return 0;
  if (isRefusedSuggestNeedle(raw)) return 0.05;
  if (/^\d+$/.test(raw)) return 0.05;
  if (raw.length === 2) return 0.15;
  if (raw.length === 3 && !/[aeiouäöü]/i.test(raw)) return 0.25;

  let score = 0.45;
  if (raw.length >= 4) score += 0.15;
  if (raw.length >= 6) score += 0.12;
  if (raw.length >= 8) score += 0.08;
  if (/\s/.test(raw)) score += 0.1;
  if (/[0-9]/.test(raw) && raw.length >= 5) score += 0.05;
  return Math.min(1, score);
}

/** Rails, legal-form noise, and slogan tokens that must never become rules. */
export function isRefusedSuggestNeedle(needle: string): boolean {
  const raw = normalizePayeeMatchText(needle);
  if (!raw) return true;
  if (isCashWithdrawalRuleNeedle(raw)) return false;
  if (GENERIC_NEEDLES.has(raw)) return true;
  if (isPaymentRailName(raw)) return true;
  return false;
}

export function isWeakSuggestCategory(category: string): boolean {
  return WEAK_SUGGEST_CATEGORIES.has(category.trim());
}

function clusteringPayee(tx: BudgetRuleSuggestTransaction): string {
  return tx.bankPayee?.trim() || tx.payee;
}

function pickClusterNeedle(payee: string): string {
  const cash = cashWithdrawalClusterNeedle(payee);
  if (cash) return cash;
  const settlement = settlementClusterNeedle(payee);
  if (settlement) return settlement;
  const primary = normalizePayeeMatchText(payeeContainsFromDescription(payee));
  if (
    primary &&
    !isRefusedSuggestNeedle(primary) &&
    scoreNeedleSpecificity(primary) >= 0.15
  ) {
    return primary.slice(0, 64);
  }
  const fallback = payeeContainsSuggestions(payee).find(
    (s) => !isRefusedSuggestNeedle(s) && scoreNeedleSpecificity(s) >= 0.15,
  );
  return normalizePayeeMatchText(fallback ?? "").slice(0, 64);
}

function clusterKey(flow: BudgetFlow, needle: string): string {
  return `${flow}::${needle}`;
}

export function suggestTransactionMatchInput(
  tx: Pick<
    BudgetRuleSuggestTransaction,
    "payee" | "amount" | "flow" | "bankPayee"
  >,
): BudgetRuleMatchInput {
  return {
    payee: tx.payee,
    amount: tx.amount,
    flow: tx.flow,
    bankPayee: tx.bankPayee,
  };
}

export function isSuggestTransactionCovered(
  rules: readonly BudgetRuleRow[],
  tx: Pick<
    BudgetRuleSuggestTransaction,
    "payee" | "amount" | "flow" | "category" | "bankPayee"
  >,
): boolean {
  if (rules.length === 0) return false;
  const match = findMatchingBudgetRule(
    [...rules],
    suggestTransactionMatchInput(tx),
  );
  if (!match) return false;
  const text = bankBookingCategorizeText(tx.bankPayee?.trim() || tx.payee);
  const cash = cashWithdrawalClusterNeedle(text);
  if (cash) {
    return (
      isCashWithdrawalRuleNeedle(match.payeeContains) &&
      normalizePayeeMatchText(match.payeeContains) === cash
    );
  }
  return match.category === tx.category && match.flow === tx.flow;
}

function amountBandForCluster(
  category: string,
  amounts: number[],
): BudgetRuleSuggestAmountBand | undefined {
  if (!AMOUNT_BAND_CATEGORIES.has(category) || amounts.length === 0) {
    return undefined;
  }
  const values = amounts.map((a) => Math.abs(a)).filter((a) => a > 0);
  if (values.length === 0) return undefined;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const mid = (min + max) / 2;
  const spread = max - min;

  if (spread <= 0.05 || (mid > 0 && spread / mid <= 0.02)) {
    const exact = roundMoney(mid);
    return { min: exact, max: exact };
  }

  if (mid > 0 && spread / mid <= 0.12) {
    const pad = Math.max(0.5, spread * 0.15);
    return {
      min: roundMoney(Math.max(0.01, min - pad)),
      max: roundMoney(max + pad),
    };
  }

  return undefined;
}

function dominantCategory(categories: string[]): {
  category: string;
  consistency: number;
} {
  const counts = new Map<string, number>();
  for (const cat of categories) {
    const key = cat.trim() || "Other";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = "Other";
  let bestCount = 0;
  for (const [cat, count] of counts) {
    if (count > bestCount) {
      best = cat;
      bestCount = count;
    }
  }
  return {
    category: best,
    consistency: categories.length > 0 ? bestCount / categories.length : 0,
  };
}

function distinctDateCount(
  txs: readonly Pick<BudgetRuleSuggestTransaction, "date">[],
): number {
  const dates = new Set<string>();
  let missing = 0;
  for (const tx of txs) {
    const day = tx.date?.slice(0, 10);
    if (day) dates.add(day);
    else missing += 1;
  }
  return dates.size + missing;
}

/**
 * Group uncovered transactions into durable-rule candidate clusters.
 * Covered lines (correct existing rule on original bank text) are ignored.
 */
export function buildClusters(
  transactions: readonly BudgetRuleSuggestTransaction[],
  existingRules: readonly BudgetRuleRow[] = [],
): BudgetRuleSuggestCluster[] {
  const rules = [...existingRules];
  type Bucket = {
    flow: BudgetFlow;
    needle: string;
    corePayee: string;
    txs: BudgetRuleSuggestTransaction[];
    hostAccountIds: string[];
  };
  const buckets = new Map<string, Bucket>();

  for (const tx of transactions) {
    if (!tx.payee?.trim() && !tx.bankPayee?.trim()) continue;
    if (!Number.isFinite(tx.amount) || tx.amount <= 0) continue;
    if (isSuggestTransactionCovered(rules, tx)) continue;

    const flow: BudgetFlow = tx.flow === "income" ? "income" : "expense";
    const needle = pickClusterNeedle(clusteringPayee(tx));
    if (
      !needle ||
      isRefusedSuggestNeedle(needle) ||
      scoreNeedleSpecificity(needle) < 0.15
    ) {
      continue;
    }

    const key = clusterKey(flow, needle);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        flow,
        needle,
        corePayee:
          cleanPayeeCore(healBankBookingPayee(clusteringPayee(tx)).title) ||
          needle,
        txs: [],
        hostAccountIds: [],
      };
      buckets.set(key, bucket);
    }
    bucket.txs.push({ ...tx, flow });
    const hostId = tx.accountId?.trim();
    if (hostId && !bucket.hostAccountIds.includes(hostId)) {
      bucket.hostAccountIds.push(hostId);
    }
    const core = cleanPayeeCore(
      healBankBookingPayee(clusteringPayee(tx)).title,
    );
    if (core && core.length < bucket.corePayee.length) {
      bucket.corePayee = core;
    }
  }

  const clusters: BudgetRuleSuggestCluster[] = [];

  for (const bucket of buckets.values()) {
    const categories = bucket.txs.map((t) => t.category);
    const { category, consistency } = dominantCategory(categories);
    const amounts = bucket.txs.map((t) => t.amount);
    const amountBand = amountBandForCluster(category, amounts);
    const examples = bucket.txs
      .slice()
      .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
      .slice(0, 3)
      .map((t) => ({
        payee: t.payee,
        amount: t.amount,
        category: t.category,
      }));

    clusters.push({
      id: clusterKey(bucket.flow, bucket.needle),
      corePayee: bucket.corePayee,
      suggestedNeedle: bucket.needle,
      flow: bucket.flow,
      amountBand,
      count: bucket.txs.length,
      totalAmount: roundMoney(
        bucket.txs.reduce((sum, t) => sum + Math.abs(t.amount), 0),
      ),
      dominantCategory: category,
      categoryConsistency: consistency,
      alreadyCovered: false,
      distinctDateCount: distinctDateCount(bucket.txs),
      exampleTransactions: examples,
      hostAccountIds: bucket.hostAccountIds,
    });
  }

  return clusters.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return b.totalAmount - a.totalAmount;
  });
}

function formatEuro(amount: number): string {
  return `${amount.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function buildRationale(
  cluster: BudgetRuleSuggestCluster,
  action: BudgetRuleSuggestionAction,
  existing?: BudgetRuleRow | null,
): string {
  const pct = Math.round(cluster.categoryConsistency * 100);
  const base = `${cluster.count} uncovered · €${formatEuro(cluster.totalAmount)} · ${pct}\u00a0% ${cluster.dominantCategory}`;
  if (action === "update" && existing) {
    if (existing.category !== cluster.dominantCategory) {
      return `${base} · update “${existing.payeeContains}” ${existing.category} → ${cluster.dominantCategory}`;
    }
    if (
      normalizePayeeMatchText(existing.payeeContains) !==
      normalizePayeeMatchText(cluster.suggestedNeedle)
    ) {
      return `${base} · broaden “${existing.payeeContains}” → “${cluster.suggestedNeedle}”`;
    }
    return `${base} · refine amount band on “${existing.payeeContains}”`;
  }
  return base;
}

export function confidenceForCluster(
  cluster: BudgetRuleSuggestCluster,
  needleScore: number,
): BudgetRuleSuggestionConfidence {
  if (
    cluster.count >= 3 &&
    cluster.categoryConsistency >= 0.9 &&
    needleScore >= 0.5 &&
    cluster.distinctDateCount >= 2
  ) {
    return "high";
  }
  if (
    cluster.count >= 2 &&
    cluster.categoryConsistency >= 0.9 &&
    needleScore >= 0.4
  ) {
    return "medium";
  }
  return "low";
}

export function findBestExistingRuleForSuggest(
  rules: readonly BudgetRuleRow[],
  candidate: BudgetRuleCandidate,
): BudgetRuleRow | null {
  const dups = findDuplicateBudgetRules([...rules], candidate);
  if (dups.length === 0) return null;
  const exact = dups.find(
    (r) =>
      normalizePayeeMatchText(r.payeeContains) ===
      normalizePayeeMatchText(candidate.payeeContains),
  );
  if (exact) return exact;
  const sameCat = dups.find((r) => r.category === candidate.category);
  return sameCat ?? dups[0] ?? null;
}

export function countRuleMatches(
  candidate: BudgetRuleCandidate,
  transactions: readonly BudgetRuleSuggestTransaction[],
): number {
  let count = 0;
  for (const tx of transactions) {
    if (ruleMatchesTransaction(candidate, suggestTransactionMatchInput(tx))) {
      count += 1;
    }
  }
  return count;
}

export function countUncoveredRuleMatches(
  candidate: BudgetRuleCandidate,
  transactions: readonly BudgetRuleSuggestTransaction[],
  existingRules: readonly BudgetRuleRow[] = [],
): number {
  let count = 0;
  for (const tx of transactions) {
    if (isSuggestTransactionCovered(existingRules, tx)) continue;
    if (ruleMatchesTransaction(candidate, suggestTransactionMatchInput(tx))) {
      count += 1;
    }
  }
  return count;
}

function countWrongCategorySteals(
  candidate: BudgetRuleCandidate,
  transactions: readonly BudgetRuleSuggestTransaction[],
  existingRules: readonly BudgetRuleRow[],
): number {
  if (existingRules.length === 0) return 0;
  let count = 0;
  for (const tx of transactions) {
    if (!ruleMatchesTransaction(candidate, suggestTransactionMatchInput(tx))) {
      continue;
    }
    const match = findMatchingBudgetRule(
      [...existingRules],
      suggestTransactionMatchInput(tx),
    );
    if (
      match &&
      match.category === tx.category &&
      match.flow === tx.flow &&
      match.category !== candidate.category
    ) {
      const text = bankBookingCategorizeText(tx.bankPayee?.trim() || tx.payee);
      if (
        cashWithdrawalClusterNeedle(text) &&
        !isCashWithdrawalRuleNeedle(match.payeeContains)
      ) {
        continue;
      }
      count += 1;
    }
  }
  return count;
}

type SuggestActionClass = "skip" | "create" | "update";

function classifySuggestAction(
  candidate: BudgetRuleCandidate,
  existing: BudgetRuleRow | null,
  newHits: number,
  wrongHits: number,
): SuggestActionClass {
  if (newHits < BUDGET_RULE_SUGGEST_MIN_NEW_HITS) return "skip";
  if (wrongHits > 0) return "skip";
  if (!existing) return "create";

  const existingNeedle = normalizePayeeMatchText(existing.payeeContains);
  const needle = normalizePayeeMatchText(candidate.payeeContains);
  const sameCategory = existing.category === candidate.category;
  const sameFlow = existing.flow === candidate.flow;
  if (!sameFlow) return "create";

  const exactNeedle = existingNeedle === needle;
  const existingBroader = !exactNeedle && needle.includes(existingNeedle);
  const candidateBroader = !exactNeedle && existingNeedle.includes(needle);
  const sameAmounts =
    (existing.amountMin ?? null) === (candidate.amountMin ?? null) &&
    (existing.amountMax ?? null) === (candidate.amountMax ?? null);

  if (exactNeedle && sameCategory && sameAmounts) return "skip";
  if (exactNeedle) return "update";
  if (existingBroader && sameCategory) return "skip";
  if (candidateBroader && sameCategory) return "update";
  if (exactNeedle || candidateBroader || existingBroader) return "update";
  return "create";
}

export function sortSuggestionsByQuality(
  suggestions: readonly BudgetRuleSuggestion[],
): BudgetRuleSuggestion[] {
  const rank: Record<BudgetRuleSuggestionConfidence, number> = {
    high: 0,
    medium: 1,
    low: 2,
  };
  return [...suggestions].sort((a, b) => {
    const conf = rank[a.confidence] - rank[b.confidence];
    if (conf !== 0) return conf;
    return b.matchPreviewCount - a.matchPreviewCount;
  });
}

/**
 * One ATM slip is high confidence with a single hit, so quality order puts
 * it after every durable merchant. Cash stays first and does not use a slot.
 */
function orderSuggestionsCashFirst(
  suggestions: readonly BudgetRuleSuggestion[],
): { cash: BudgetRuleSuggestion[]; rest: BudgetRuleSuggestion[] } {
  const cash: BudgetRuleSuggestion[] = [];
  const rest: BudgetRuleSuggestion[] = [];
  for (const suggestion of suggestions) {
    if (suggestion.cashWithdrawal) cash.push(suggestion);
    else rest.push(suggestion);
  }
  return {
    cash: sortSuggestionsByQuality(cash),
    rest: sortSuggestionsByQuality(rest),
  };
}

function greedyPickByNewCoverage(
  suggestions: BudgetRuleSuggestion[],
  universe: readonly BudgetRuleSuggestTransaction[],
  existingRules: readonly BudgetRuleRow[],
  max: number,
): BudgetRuleSuggestion[] {
  const remaining = new Set<number>();
  for (let i = 0; i < universe.length; i++) {
    const tx = universe[i];
    if (tx && !isSuggestTransactionCovered(existingRules, tx)) {
      remaining.add(i);
    }
  }
  const picked: BudgetRuleSuggestion[] = [];
  const { cash, rest } = orderSuggestionsCashFirst(suggestions);
  let capped = 0;

  for (const suggestion of [...cash, ...rest]) {
    const isCash = suggestion.cashWithdrawal === true;
    if (!isCash && capped >= max) break;
    const candidate: BudgetRuleCandidate = {
      payeeContains: suggestion.payeeContains,
      amountMin: suggestion.amountMin ?? null,
      amountMax: suggestion.amountMax ?? null,
      category: suggestion.category,
      flow: suggestion.flow,
    };
    const hits: number[] = [];
    for (const i of remaining) {
      const tx = universe[i];
      if (
        tx &&
        ruleMatchesTransaction(candidate, suggestTransactionMatchInput(tx))
      ) {
        hits.push(i);
      }
    }
    const minHits = isCash ? 1 : BUDGET_RULE_SUGGEST_MIN_NEW_HITS;
    if (hits.length < minHits) continue;
    for (const i of hits) remaining.delete(i);
    picked.push({ ...suggestion, matchPreviewCount: hits.length });
    if (!isCash) capped += 1;
  }
  return picked;
}

/**
 * Local (no-AI) rule proposals from uncovered clusters.
 * `matchPreviewCount` is new uncovered hits when `matchUniverse` is set.
 */
export function proposeRulesLocal(
  clusters: readonly BudgetRuleSuggestCluster[],
  existingRules: readonly BudgetRuleRow[] = [],
  options: {
    maxSuggestions?: number;
    matchUniverse?: readonly BudgetRuleSuggestTransaction[];
    customCategories?: readonly BudgetCustomCategory[];
  } = {},
): BudgetRuleSuggestion[] {
  const max = options.maxSuggestions ?? BUDGET_RULE_SUGGEST_MAX;
  const custom = options.customCategories ?? [];
  const rules = [...existingRules];
  const universe = options.matchUniverse;
  const suggestions: BudgetRuleSuggestion[] = [];

  for (const cluster of clusters) {
    if (cluster.alreadyCovered) continue;
    const needle = normalizePayeeMatchText(cluster.suggestedNeedle).slice(
      0,
      64,
    );
    const cashCluster = isCashWithdrawalRuleNeedle(needle);
    if (!cashCluster) {
      if (cluster.count < BUDGET_RULE_SUGGEST_MIN_COUNT) continue;
      if (cluster.distinctDateCount < BUDGET_RULE_SUGGEST_MIN_DISTINCT_DATES) {
        continue;
      }
      if (cluster.categoryConsistency < BUDGET_RULE_SUGGEST_MIN_CONSISTENCY) {
        continue;
      }
    }

    const needleScore = scoreNeedleSpecificity(needle);
    if (isRefusedSuggestNeedle(needle)) continue;
    if (!cashCluster && needleScore < BUDGET_RULE_SUGGEST_MIN_NEEDLE_SCORE) {
      continue;
    }

    if (cashCluster) {
      const already = rules.some(
        (rule) =>
          rule.flow === cluster.flow &&
          normalizePayeeMatchText(rule.payeeContains) === needle,
      );
      if (already) continue;
      suggestions.push({
        action: "create",
        payeeContains: needle,
        amountMin: null,
        amountMax: null,
        category: CASH_WITHDRAWAL_SPENDING_CATEGORY,
        flow: cluster.flow === "income" ? "expense" : cluster.flow,
        priority: BUDGET_RULE_CASH_WITHDRAWAL_PRIORITY,
        rationale: `${cluster.count} cash withdrawals · €${formatEuro(cluster.totalAmount)} · spending, or a cash account you keep`,
        matchPreviewCount: cluster.count,
        confidence: "high",
        clusterId: cluster.id,
        examplePayees: budgetSuggestExampleLabels(
          cluster.exampleTransactions.map((ex) => ex.payee),
          { cashWithdrawal: true },
        ),
        cashWithdrawal: true,
        hostAccountIds: cluster.hostAccountIds,
      });
      continue;
    }

    const category = resolveAcceptableRuleCategory(
      cluster.dominantCategory,
      cluster.flow,
      custom,
    );
    if (!category || isWeakSuggestCategory(category)) continue;

    const amountMin = cluster.amountBand?.min ?? null;
    const amountMax = cluster.amountBand?.max ?? null;

    const candidate: BudgetRuleCandidate = {
      payeeContains: needle,
      amountMin,
      amountMax,
      category,
      flow: cluster.flow,
    };

    const newHits =
      universe != null
        ? countUncoveredRuleMatches(candidate, universe, rules)
        : cluster.count;
    const wrongHits =
      universe != null
        ? countWrongCategorySteals(candidate, universe, rules)
        : 0;

    if (isSuggestCandidateBlockedByConflicts(rules, candidate)) continue;

    const existing = findBestExistingRuleForSuggest(rules, candidate);
    const action = classifySuggestAction(
      candidate,
      existing,
      newHits,
      wrongHits,
    );
    if (action === "skip") continue;

    suggestions.push({
      action,
      payeeContains: needle,
      amountMin,
      amountMax,
      category,
      flow: cluster.flow,
      rationale: buildRationale(
        cluster,
        action,
        action === "update" ? existing : null,
      ),
      matchPreviewCount: newHits,
      confidence: confidenceForCluster(cluster, needleScore),
      existingRuleId: action === "update" ? existing?.id : undefined,
      clusterId: cluster.id,
      examplePayees: cluster.exampleTransactions
        .map((ex) => bankBookingHeadline(ex.payee) || ex.payee)
        .filter(Boolean)
        .slice(0, 2),
    });
  }

  const deduped = dedupeBudgetRuleSuggestionsByNeedleFlow(suggestions);
  if (universe != null) {
    return greedyPickByNewCoverage(deduped, universe, rules, max);
  }
  const { cash, rest } = orderSuggestionsCashFirst(deduped);
  return [...cash, ...rest.slice(0, max)];
}

export function toSuggestTransaction(row: {
  id?: string;
  payee: string;
  amount: number;
  flow: string;
  category: string;
  bankPayee?: string | null;
  date?: string;
  accountId?: string | null;
}): BudgetRuleSuggestTransaction {
  return {
    id: row.id,
    payee: row.payee,
    amount: row.amount,
    flow: row.flow === "income" ? "income" : "expense",
    category: row.category,
    bankPayee: row.bankPayee?.trim() ? row.bankPayee : null,
    date: row.date,
    accountId: row.accountId?.trim() ? row.accountId : null,
  };
}
