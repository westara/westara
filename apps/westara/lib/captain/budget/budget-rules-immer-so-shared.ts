/**
 * Immer-so after a category save. Pure: the save itself inserts nothing.
 * Confirming writes one future-only rule. Ja later applies only the rows
 * whose winner is that rule.
 */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { normalizeRulePattern } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import { isRuleAssistedTransaction } from "@/lib/captain/budget/budget-rules-analytics-shared";
import {
  type BudgetRuleApplyPlanInputTx,
  planBudgetRulesApply,
} from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import {
  type BudgetRuleRow,
  normalizePayeeNeedle,
  payeeMatchesRule,
} from "@/lib/captain/budget/budget-rules-shared";

const COUNT_PREFIX = "westara.rules.immerSo.count.v1:";
const SUPPRESS_PREFIX = "westara.rules.immerSo.suppress.v1:";

export type ImmerSoStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type ImmerSoBooking = {
  id: string;
  payee: string;
  bankPayee?: string | null;
  amount: number;
  flow: BudgetFlow;
  category: string;
  date: string;
  splitRole?: "identity" | "leg" | null;
};

export type ImmerSoOffer = {
  needle: string;
  flow: BudgetFlow;
  category: string;
  payeeLabel: string;
  phase: "quiet" | "evidence";
  evidenceCount: number;
  storageKey: string;
};

export type ImmerSoPreview = {
  ownerId: string;
  needle: string;
  flow: BudgetFlow;
  category: string;
  payeeLabel: string;
  evidenceCount: number;
  storageKey: string;
};

export type ImmerSoConfirmPlan = {
  payeeContains: string;
  amountMin: null;
  amountMax: null;
  category: string;
  flow: BudgetFlow;
  source: "merken";
  applyToPast: false;
};

/** A category save never inserts a rule and never applies one. */
export function planImmerSoCategorySave(): {
  insertsRule: false;
  appliesRules: false;
} {
  return { insertsRule: false, appliesRules: false };
}

export function immerSoStorageKey(needle: string, flow: BudgetFlow): string {
  return `${normalizeRulePattern(needle)}\0${flow}`;
}

/** Bank text when it is set. Otherwise the display payee. */
export function immerSoNeedle(input: {
  payee: string;
  bankPayee?: string | null;
}): string {
  const bank = input.bankPayee?.trim() ?? "";
  const source = bank.length > 0 ? bank : input.payee;
  return normalizePayeeNeedle(source);
}

export function immerSoPhase(priorCount: number): "quiet" | "evidence" {
  return priorCount >= 1 ? "evidence" : "quiet";
}

export function buildImmerSoOffer(input: {
  booking: ImmerSoBooking;
  rules: readonly BudgetRuleRow[];
  bookings: readonly ImmerSoBooking[];
  suppressed: boolean;
  priorCount: number;
}): ImmerSoOffer | null {
  if (input.booking.splitRole === "identity") return null;
  if (input.suppressed) return null;
  const needle = immerSoNeedle(input.booking);
  if (needle.length < 2) return null;
  if (
    isRuleAssistedTransaction([...input.rules], {
      payee: input.booking.payee,
      amount: input.booking.amount,
      flow: input.booking.flow,
      category: input.booking.category,
      bankPayee: input.booking.bankPayee,
    })
  ) {
    return null;
  }

  let evidenceCount = 0;
  for (const row of input.bookings) {
    if (row.id === input.booking.id || row.splitRole === "identity") continue;
    if (row.flow !== input.booking.flow) continue;
    if (row.category !== input.booking.category) continue;
    const haystack = row.bankPayee?.trim() ? row.bankPayee : row.payee;
    if (payeeMatchesRule(haystack, needle)) evidenceCount += 1;
  }

  return {
    needle,
    flow: input.booking.flow,
    category: input.booking.category,
    payeeLabel: input.booking.payee.trim() || needle,
    phase: immerSoPhase(input.priorCount),
    evidenceCount,
    storageKey: immerSoStorageKey(needle, input.booking.flow),
  };
}

export function planImmerSoConfirm(
  offer: Pick<ImmerSoOffer, "needle" | "category" | "flow">,
): ImmerSoConfirmPlan {
  return {
    payeeContains: offer.needle,
    amountMin: null,
    amountMax: null,
    category: offer.category,
    flow: offer.flow,
    source: "merken",
    applyToPast: false,
  };
}

/** Rows whose full-list winner is this rule and whose category or flow differs. */
export function immerSoWinnerMismatchIds(
  ruleId: string,
  rules: readonly BudgetRuleRow[],
  bookings: readonly ImmerSoBooking[],
): string[] {
  const plan = planBudgetRulesApply(
    [...rules],
    bookings.map(
      (row): BudgetRuleApplyPlanInputTx => ({
        id: row.id,
        date: row.date,
        payee: row.payee,
        amount: row.amount,
        flow: row.flow,
        category: row.category,
        bankPayee: row.bankPayee ?? null,
        splitRole: row.splitRole ?? null,
      }),
    ),
  );
  return plan.items
    .filter(
      (item) =>
        item.ruleId === ruleId &&
        (item.fromCategory !== item.toCategory || item.flow !== item.toFlow),
    )
    .map((item) => item.transactionId);
}

function readJson(storage: ImmerSoStorage, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function readImmerSoCount(
  storage: ImmerSoStorage,
  ownerId: string,
  key: string,
): number {
  const parsed = readJson(storage, COUNT_PREFIX + ownerId);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return 0;
  const value = (parsed as Record<string, unknown>)[key];
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

export function bumpImmerSoCount(
  storage: ImmerSoStorage,
  ownerId: string,
  key: string,
): number {
  const next = readImmerSoCount(storage, ownerId, key) + 1;
  const parsed = readJson(storage, COUNT_PREFIX + ownerId);
  const map: Record<string, unknown> =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? { ...(parsed as Record<string, unknown>) }
      : {};
  map[key] = next;
  storage.setItem(COUNT_PREFIX + ownerId, JSON.stringify(map));
  return next;
}

export function immerSoSuppressed(
  storage: ImmerSoStorage,
  ownerId: string,
  key: string,
): boolean {
  const parsed = readJson(storage, SUPPRESS_PREFIX + ownerId);
  return Array.isArray(parsed) && parsed.includes(key);
}

export function suppressImmerSo(
  storage: ImmerSoStorage,
  ownerId: string,
  key: string,
): void {
  const parsed = readJson(storage, SUPPRESS_PREFIX + ownerId);
  const list = Array.isArray(parsed)
    ? parsed.filter((item): item is string => typeof item === "string")
    : [];
  if (!list.includes(key)) list.push(key);
  storage.setItem(SUPPRESS_PREFIX + ownerId, JSON.stringify(list));
}
