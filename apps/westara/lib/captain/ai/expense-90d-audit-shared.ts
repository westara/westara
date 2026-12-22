/**
 * Ausgaben 90-day audit facts (Phase 1). Pure, no LLM.
 */

import {
  isArt9ExcludedCategory,
  matchesArt9CustomLabel,
} from "@/lib/captain/ai/art9-exclusions-shared";
import {
  buildCategoryMovers90d,
  buildCfoPack,
  type CfoPackActual,
  type CfoPackRecurringPayee,
  type CfoPackSpikeRow,
} from "@/lib/captain/ai/cfo-pack-shared";
import {
  CATEGORY_MOVER_MIN_DELTA,
  CATEGORY_MOVER_MIN_PREVIOUS,
  EXPENSE_90D_FACTS_MAX,
  NEW_RECURRING_MIN_QUARTER_EUROS,
} from "@/lib/captain/ai/companion-deterministic-constants-shared";
import {
  dominantQuarterCategory,
  passesCategoryMoverMateriality,
  passesNewRecurringCadence,
  passesSpikeMateriality,
} from "@/lib/captain/ai/expense-90d-audit-materiality-shared";
import { overviewFactHash } from "@/lib/captain/ai/overview-insights-shared";
import { normalizeBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import { budgetCategoryMessageKey } from "@/lib/captain/budget/budget-category-slugs";
import {
  budgetSpendBookingHref,
  budgetSpendHref,
  budgetSpendInboxSearchHref,
} from "@/lib/captain/budget/budget-period-shared";
import { toReadableMerchantCase } from "@/lib/captain/budget/derive-card-merchant-shared";
import { CONTRACT_NAV_HREF } from "@/lib/captain/contracts/contracts-shared";

export const EXPENSE_90D_FACT_KINDS = [
  "category_mover",
  "spike",
  "new_recurring",
] as const;

export type Expense90dFactKind = (typeof EXPENSE_90D_FACT_KINDS)[number];

export type Expense90dFact = {
  id: string;
  kind: Expense90dFactKind;
  scopeKey: string;
  values: Record<string, number>;
  labels: {
    categoryKey?: string;
    customCategory?: string;
    payee?: string;
    /** Canonical category for the row glyph. */
    iconCategory?: string;
  };
  href: string;
};

export type Expense90dAuditInput = {
  asOf: string;
  actuals: readonly CfoPackActual[];
  scopeKey: string;
  personQuery?: string | null;
  contractsEnabled?: boolean;
};

function buildExpense90dFactId(input: {
  kind: Expense90dFactKind;
  scopeKey: string;
  values: Record<string, number>;
  label?: string;
}): string {
  const values = Object.keys(input.values)
    .sort()
    .map((key) => `${key}=${input.values[key]}`)
    .join(",");
  const raw = [input.kind, input.scopeKey, input.label ?? "", values].join("|");
  return `e90-${overviewFactHash(raw)}`;
}

function categoryLabels(category: string): Expense90dFact["labels"] {
  const canonical = normalizeBudgetCategory(category, "expense");
  const key = budgetCategoryMessageKey(canonical);
  const labels = key
    ? { categoryKey: key }
    : { customCategory: canonical.trim() };
  return { ...labels, iconCategory: canonical };
}

function displayPayee(payee: string): string {
  return toReadableMerchantCase(payee);
}

function art9SafeCategory(category: string): boolean {
  return !isArt9ExcludedCategory(category);
}

function art9SafePayee(payee: string): boolean {
  return !matchesArt9CustomLabel(payee);
}

function categoryMoverFact(
  input: Expense90dAuditInput,
  mover: {
    category: string;
    delta: number;
    current90: number;
    previous90: number;
  },
): Expense90dFact | null {
  if (!art9SafeCategory(mover.category)) return null;
  const values = {
    delta: mover.delta,
    current90: mover.current90,
    previous90: mover.previous90,
  };
  return {
    id: buildExpense90dFactId({
      kind: "category_mover",
      scopeKey: input.scopeKey,
      values,
      label: mover.category,
    }),
    kind: "category_mover",
    scopeKey: input.scopeKey,
    values,
    labels: categoryLabels(mover.category),
    href: budgetSpendHref(
      Number(input.asOf.slice(0, 4)),
      Number(input.asOf.slice(5, 7)),
      mover.category,
      "expense",
      input.personQuery,
    ),
  };
}

function spikeFact(
  input: Expense90dAuditInput,
  spike: CfoPackSpikeRow,
): Expense90dFact | null {
  if (!art9SafeCategory(spike.category)) return null;
  if (!art9SafePayee(spike.payee)) return null;
  const values = {
    amount: spike.amount,
    median: spike.medianBaseline ?? 0,
  };
  return {
    id: buildExpense90dFactId({
      kind: "spike",
      scopeKey: input.scopeKey,
      values,
      label: spike.payee,
    }),
    kind: "spike",
    scopeKey: input.scopeKey,
    values,
    labels: {
      ...categoryLabels(spike.category),
      payee: displayPayee(spike.payee),
    },
    href: budgetSpendBookingHref(spike.date, {
      tx: spike.id,
      person: input.personQuery,
    }),
  };
}

function newRecurringFact(
  input: Expense90dAuditInput,
  row: CfoPackRecurringPayee,
): Expense90dFact | null {
  if (!art9SafePayee(row.payee)) return null;
  if (row.amount < NEW_RECURRING_MIN_QUARTER_EUROS) return null;
  const category = dominantQuarterCategory(
    input.actuals,
    input.asOf,
    row.payee,
  );
  if (category && !art9SafeCategory(category)) return null;
  const values = { amount: row.amount, count: row.count };
  const year = Number(input.asOf.slice(0, 4));
  const month = Number(input.asOf.slice(5, 7));
  const href =
    input.contractsEnabled === true
      ? (() => {
          const params = new URLSearchParams();
          if (input.personQuery?.trim()) {
            params.set("person", input.personQuery.trim());
          }
          return params.toString()
            ? `${CONTRACT_NAV_HREF}?${params}`
            : CONTRACT_NAV_HREF;
        })()
      : budgetSpendInboxSearchHref(year, month, row.payee, input.personQuery);
  return {
    id: buildExpense90dFactId({
      kind: "new_recurring",
      scopeKey: input.scopeKey,
      values,
      label: row.payee,
    }),
    kind: "new_recurring",
    scopeKey: input.scopeKey,
    values,
    labels: {
      ...(category ? categoryLabels(category) : {}),
      payee: displayPayee(row.payee),
    },
    href,
  };
}

export function buildExpense90dFacts(
  input: Expense90dAuditInput,
): Expense90dFact[] {
  const pack = buildCfoPack({
    asOf: input.asOf,
    cashOnHand: 0,
    actuals: input.actuals,
  });
  if (pack.emptyReason === "need-90d") return [];

  const facts: Expense90dFact[] = [];

  const movers = buildCategoryMovers90d(input.actuals, input.asOf, {
    minDelta: CATEGORY_MOVER_MIN_DELTA,
    minPrevious: CATEGORY_MOVER_MIN_PREVIOUS,
    max: 5,
  });
  for (const mover of movers) {
    if (!passesCategoryMoverMateriality(input.actuals, input.asOf, mover)) {
      continue;
    }
    const fact = categoryMoverFact(input, mover);
    if (fact) {
      facts.push(fact);
      break;
    }
  }

  for (const spike of pack.spike5) {
    if (!passesSpikeMateriality(input.actuals, input.asOf, spike)) continue;
    const fact = spikeFact(input, spike);
    if (fact) {
      facts.push(fact);
      break;
    }
  }

  for (const row of pack.newRecurring) {
    if (!passesNewRecurringCadence(input.actuals, input.asOf, row.payee)) {
      continue;
    }
    const fact = newRecurringFact(input, row);
    if (fact) {
      facts.push(fact);
      break;
    }
  }

  return facts.slice(0, EXPENSE_90D_FACTS_MAX);
}

export function visibleExpense90dFacts(
  facts: readonly Expense90dFact[],
  hiddenIds: ReadonlySet<string>,
): Expense90dFact[] {
  return facts.filter((fact) => !hiddenIds.has(fact.id));
}
