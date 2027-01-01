/**
 * Day-0 Autopilot starter pack — own-account transfer needles + a tiny
 * high-precision brand catalog. Pure: no DB, no IBAN, no personal names.
 */

import { isCashAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  type BudgetFlow,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_RULE_DEFAULT_PRIORITY,
  BUDGET_RULE_DISPLAY_PAYEE_MAX,
  type BudgetRuleCandidate,
  findDuplicateBudgetRules,
  normalizeBudgetRuleDisplayPayee,
  normalizePayeeNeedle,
} from "@/lib/captain/budget/budget-rules-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

export const BUDGET_RULE_STARTER_TRANSFER_PRIORITY = 200;
export const BUDGET_RULE_STARTER_SETTLEMENT_PRIORITY = 180;

export type StarterBudgetRulesMode = "bank_ingest" | "account_change";

export type StarterBudgetRuleKind = "transfer" | "settlement" | "category";

export type StarterBudgetRuleCandidate = BudgetRuleCandidate & {
  priority: number;
  displayPayee: string | null;
  kind: StarterBudgetRuleKind;
};

export type StarterBudgetRuleAccount = {
  name: string;
  accountType: string | null | undefined;
  isActive?: boolean;
};

const STARTER_PLACEHOLDER_SUFFIX = /\(\s*(start|starter)\s*\)\s*$/i;

/** Product-type tokens that are too weak as a payee needle on their own. */
const WEAK_ACCOUNT_TOKENS = new Set([
  "giro",
  "girokonto",
  "kontokorrent",
  "konto",
  "checking",
  "savings",
  "saving",
  "account",
  "current",
  "corrente",
  "cuenta",
  "epargne",
  "risparmio",
  "ahorro",
  "credit",
  "card",
  "carte",
  "tarjeta",
  "visa",
  "mastercard",
  "bank",
  "cash",
  "start",
  "starter",
  "depot",
  "brokerage",
  "broker",
  "wallet",
  "monedero",
  "btc",
  "exchange",
  "boerse",
  "boers",
]);

/** Whole-name shells (Ops starter labels and generic products). */
const WEAK_ACCOUNT_FULL_NAMES = new Set([
  "checking",
  "checking 2",
  "giro",
  "giro 2",
  "kontokorrent",
  "savings",
  "sparen",
  "sparkonto",
  "tagesgeld",
  "kreditkarte",
  "credit card",
  "tarjeta de credito",
  "carte de credit",
  "carta di credito",
  "depot",
  "depot 2",
  "broker",
  "broker 2",
]);

/** Needles that steal too many German/English bookings (suffix / noise). */
const BLOCKED_NEEDLES = new Set([
  "ing",
  "ung",
  "ion",
  "sch",
  "che",
  "the",
  "and",
  "und",
  "der",
  "die",
  "das",
  "von",
  "fur",
  "fuer",
  "eur",
  "gmbh",
  "ag",
  "se",
  "kg",
  "ltd",
  "inc",
  "llc",
]);

const IBAN_LIKE = /^[a-z]{2}\d{2}[a-z0-9]+$/;
const IBAN_PREFIX = /^[a-z]{2}\d{2}$/;
const IBAN_EMBEDDED = /[a-z]{2}\d{2}[a-z0-9]{10,}/;
const LONG_DIGIT_RUN = /^\d{10,}$/;

function compactAlnum(value: string): string {
  return value.replace(/\s+/g, "");
}

function isIbanLikeNeedle(value: string): boolean {
  const compact = compactAlnum(value);
  return (
    IBAN_LIKE.test(compact) ||
    IBAN_PREFIX.test(compact) ||
    IBAN_EMBEDDED.test(compact) ||
    LONG_DIGIT_RUN.test(compact)
  );
}

export function starterBudgetRuleOfferedKey(
  flow: BudgetFlow,
  payeeContains: string,
): string {
  return `${flow}:${normalizePayeeNeedle(payeeContains)}`;
}

export function normalizeStarterBudgetRulesOffered(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const key = item.trim().toLowerCase();
    if (key.length < 3 || key.length > 80) continue;
    if (!key.includes(":")) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

export function mergeStarterBudgetRulesOffered(
  existing: readonly string[],
  keys: readonly string[],
): string[] {
  const next = normalizeStarterBudgetRulesOffered([...existing]);
  const seen = new Set(next);
  for (const key of keys) {
    const normalized = key.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    if (!normalized.includes(":")) continue;
    seen.add(normalized);
    next.push(normalized);
  }
  return next;
}

function stripStarterPlaceholder(name: string): string {
  return name
    .replace(STARTER_PLACEHOLDER_SUFFIX, "")
    .replace(/\s+/g, " ")
    .trim();
}

function foldedAccountName(name: string): string {
  return foldEuropeanLetters(name)
    .replace(/[-_/]+/g, " ")
    .replace(/[^a-z0-9.+ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Distinctive payee needle from a captain-typed account name.
 * Never IBAN. Never generic Giro / Checking / Kreditkarte shells.
 */
export function distinctiveAccountRuleNeedle(name: string): string | null {
  const stripped = stripStarterPlaceholder(name);
  if (!stripped) return null;
  const folded = foldedAccountName(stripped);
  if (!folded) return null;
  if (isIbanLikeNeedle(folded)) return null;
  if (WEAK_ACCOUNT_FULL_NAMES.has(folded)) return null;

  const tokens = folded.split(" ").filter((token) => {
    if (token.length < 2) return false;
    if (/^\d+$/.test(token)) return false;
    if (WEAK_ACCOUNT_TOKENS.has(token)) return false;
    if (isIbanLikeNeedle(token)) return false;
    return true;
  });
  if (tokens.length === 0) return null;
  if (isIbanLikeNeedle(tokens.join(" "))) return null;

  const needle = normalizePayeeNeedle(tokens.join(" "));
  if (needle.length < 3) return null;
  if (BLOCKED_NEEDLES.has(needle)) return null;
  if (
    tokens.length === 1 &&
    needle.length < 4 &&
    !/\d/.test(needle) &&
    !/^[a-z]{3}$/.test(needle)
  ) {
    return null;
  }
  return needle;
}

function isStarterTransferAccountType(
  accountType: string | null | undefined,
): boolean {
  return isCashAccountType(accountType) || accountType === "bank_portfolio";
}

export function starterRuleAccounts(
  rows: readonly StarterBudgetRuleAccount[],
): StarterBudgetRuleAccount[] {
  return rows.filter(
    (row) =>
      row.isActive !== false &&
      isStarterTransferAccountType(row.accountType) &&
      Boolean(row.name.trim()),
  );
}

function bothFlows(
  payeeContains: string,
  category: string,
  priority: number,
  kind: StarterBudgetRuleKind,
  displayPayee: string | null = null,
): StarterBudgetRuleCandidate[] {
  return (["expense", "income"] as const).map((flow) => ({
    payeeContains,
    amountMin: null,
    amountMax: null,
    category,
    flow,
    priority,
    displayPayee,
    kind,
  }));
}

export function starterSettlementRuleCandidates(): StarterBudgetRuleCandidate[] {
  return [
    "kartenabrechnung",
    "visa abrechnung",
    "mastercard abrechnung",
    "wertpapierabrechnung",
    "effektenabrechnung",
    "umbuchung",
  ].flatMap((needle) =>
    bothFlows(
      needle,
      BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      BUDGET_RULE_STARTER_SETTLEMENT_PRIORITY,
      "settlement",
    ),
  );
}

export function starterCategoryRuleCandidates(): StarterBudgetRuleCandidate[] {
  const expense = (
    needle: string,
    category: string,
  ): StarterBudgetRuleCandidate => ({
    payeeContains: needle,
    amountMin: null,
    amountMax: null,
    category,
    flow: "expense",
    priority: BUDGET_RULE_DEFAULT_PRIORITY,
    displayPayee: null,
    kind: "category",
  });
  const income = (
    needle: string,
    category: string,
  ): StarterBudgetRuleCandidate => ({
    payeeContains: needle,
    amountMin: null,
    amountMax: null,
    category,
    flow: "income",
    priority: BUDGET_RULE_DEFAULT_PRIORITY,
    displayPayee: null,
    kind: "category",
  });
  return [
    expense("rewe", "Groceries"),
    expense("edeka", "Groceries"),
    expense("aldi", "Groceries"),
    expense("lidl", "Groceries"),
    expense("kaufland", "Groceries"),
    expense("penny", "Groceries"),
    expense("rossmann", "Personal Care"),
    expense("aral", "Transport"),
    expense("shell", "Transport"),
    expense("tankstelle", "Transport"),
    expense("netflix", "Subscriptions"),
    expense("spotify", "Subscriptions"),
    expense("rundfunkbeitrag", "Utilities"),
    income("kindergeld", "Government Benefits"),
    income("gehalt", "Salary — Full-time"),
    income("payroll", "Salary — Full-time"),
  ];
}

export function starterTransferRuleCandidates(
  accounts: readonly StarterBudgetRuleAccount[],
): StarterBudgetRuleCandidate[] {
  const out: StarterBudgetRuleCandidate[] = [];
  const seen = new Set<string>();
  for (const account of starterRuleAccounts(accounts)) {
    const needle = distinctiveAccountRuleNeedle(account.name);
    if (!needle) continue;
    const displayPayee = normalizeBudgetRuleDisplayPayee(
      stripStarterPlaceholder(account.name).slice(
        0,
        BUDGET_RULE_DISPLAY_PAYEE_MAX,
      ),
    );
    for (const candidate of bothFlows(
      needle,
      BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      BUDGET_RULE_STARTER_TRANSFER_PRIORITY,
      "transfer",
      displayPayee,
    )) {
      const key = starterBudgetRuleOfferedKey(
        candidate.flow,
        candidate.payeeContains,
      );
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(candidate);
    }
  }
  return out;
}

function existingAsRows(
  existing: readonly BudgetRuleCandidate[],
): Parameters<typeof findDuplicateBudgetRules>[0] {
  return existing.map((rule, index) => ({
    id: rule.id ?? `existing-${index}`,
    payeeContains: rule.payeeContains,
    amountMin: rule.amountMin ?? null,
    amountMax: rule.amountMax ?? null,
    category: rule.category,
    flow: rule.flow,
    priority: 0,
    lastAppliedAt: null,
    createdAt: "",
  }));
}

export function planStarterBudgetRules(input: {
  mode: StarterBudgetRulesMode;
  accounts: readonly StarterBudgetRuleAccount[];
  offered: readonly string[];
  existingRules: readonly BudgetRuleCandidate[];
}): {
  toInsert: StarterBudgetRuleCandidate[];
  offeredKeys: string[];
} {
  const offered = new Set(normalizeStarterBudgetRulesOffered(input.offered));
  const firstIngest = offered.size === 0;
  if (input.mode === "account_change" && firstIngest) {
    return { toInsert: [], offeredKeys: [] };
  }

  const catalog: StarterBudgetRuleCandidate[] = [];
  if (firstIngest) {
    catalog.push(...starterCategoryRuleCandidates());
  }
  catalog.push(...starterSettlementRuleCandidates());
  catalog.push(...starterTransferRuleCandidates(input.accounts));

  const offeredKeys = catalog.map((candidate) =>
    starterBudgetRuleOfferedKey(candidate.flow, candidate.payeeContains),
  );

  const existing = existingAsRows(input.existingRules);
  const toInsert: StarterBudgetRuleCandidate[] = [];
  const insertedKeys = new Set<string>();
  for (const candidate of catalog) {
    const key = starterBudgetRuleOfferedKey(
      candidate.flow,
      candidate.payeeContains,
    );
    if (offered.has(key) || insertedKeys.has(key)) continue;
    const duplicates = findDuplicateBudgetRules(existing, {
      payeeContains: candidate.payeeContains,
      amountMin: null,
      amountMax: null,
      category: candidate.category,
      flow: candidate.flow,
    });
    if (duplicates.length > 0) continue;
    insertedKeys.add(key);
    existing.push({
      id: `starter-${existing.length}`,
      payeeContains: candidate.payeeContains,
      amountMin: null,
      amountMax: null,
      category: candidate.category,
      flow: candidate.flow,
      priority: candidate.priority,
      lastAppliedAt: null,
      createdAt: "",
    });
    toInsert.push(candidate);
  }

  return { toInsert, offeredKeys };
}
