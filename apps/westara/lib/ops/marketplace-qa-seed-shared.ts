/**
 * Synthetic rows for the Ops marketplace QA seed.
 *
 * Pure data only. The server module writes them. Nothing here is a real
 * captain, a real payee, or a demo-dataset copy.
 *
 * Cash wallets are not in this plan. Portemonnaie stays on
 * `POST /api/ops/budget/portemonnaie-seed`.
 */

import { isArt9ExcludedCategory } from "@/lib/captain/ai/art9-exclusions-shared";
import type { BudgetSeedRow } from "@/lib/captain/budget/seed-german-family";
import { buildGermanFamilyBudgetSeed } from "@/lib/captain/budget/seed-german-family";

/** Account slugs this seed owns. Undo deletes this prefix only. */
export const QA_MARKETPLACE_SLUG_PREFIX = "qa-synthetic-marketplace-";

export const QA_MARKETPLACE_DEPOT_SLUG = `${QA_MARKETPLACE_SLUG_PREFIX}depot`;
export const QA_MARKETPLACE_GIRO_SLUG = `${QA_MARKETPLACE_SLUG_PREFIX}giro`;
export const QA_MARKETPLACE_VEHICLE_SLUG = `${QA_MARKETPLACE_SLUG_PREFIX}vehicle`;
export const QA_MARKETPLACE_VALUABLE_SLUG = `${QA_MARKETPLACE_SLUG_PREFIX}valuable`;

/** Payee / display-name prefix. Portemonnaie uses the exact payee `QA SYNTHETIC`. */
export const QA_MARKETPLACE_PAYEE_PREFIX = "QA SYNTHETIC";

/**
 * Exact marker on budget entries and contracts this seed inserts.
 * Undo matches this string, not a prefix, so a nearby note stays.
 */
export const QA_MARKETPLACE_NOTE = "qa-synthetic-marketplace";

/** `budget_rules.normalized_pattern` prefix. Undo key, not the payee fold. */
export const QA_MARKETPLACE_RULE_PATTERN_PREFIX = "qa-synthetic-marketplace";

/**
 * August–October 2026. October matches the MCP example
 * `get_budget_summary({ year: 2026, month: 10 })`. Not the full 2025–2026 book.
 */
export const QA_MARKETPLACE_SLICE = [
  { year: 2026, month: 8 },
  { year: 2026, month: 9 },
  { year: 2026, month: 10 },
] as const;

const ILLIQUID_PRIOR_RE = /^qa-synthetic-marketplace:illiquid-prior=([01])$/;

/**
 * Stored on the synthetic depot's `external_account_id`.
 * `true` means Sachwerte were already on, so undo must not turn them off.
 */
export function marketplaceQaIlliquidPriorMarker(
  priorEnabled: boolean,
): string {
  return `qa-synthetic-marketplace:illiquid-prior=${priorEnabled ? "1" : "0"}`;
}

export function parseMarketplaceQaIlliquidPrior(
  externalAccountId: string | null | undefined,
): boolean | null {
  const match = ILLIQUID_PRIOR_RE.exec(externalAccountId ?? "");
  if (!match) return null;
  return match[1] === "1";
}

export function marketplaceQaImportHash(key: string): string {
  return `qa-synthetic-marketplace:${key}`;
}

export type MarketplaceQaAccountSpec = {
  slug: string;
  name: string;
  accountType: "bank_portfolio" | "bank_cash" | "vehicle" | "valuable";
  yourValue: string | null;
  includeInTotal: boolean;
};

export type MarketplaceQaHoldingSpec = {
  symbol: string;
  name: string;
  assetClass: "etf" | "eu_equity";
  quantity: string;
  lastPrice: string;
  marketValue: string;
};

export type MarketplaceQaTransactionSpec = {
  key: string;
  date: string;
  payee: string;
  amount: string;
  flow: "income" | "expense";
  category: string;
};

export type MarketplaceQaRuleSpec = {
  payeeContains: string;
  displayPayee: string;
  normalizedPattern: string;
  category: string;
  flow: "income" | "expense";
};

export type MarketplaceQaContractSpec = {
  displayName: string;
  category: string;
  lastAmount: string;
  cadence: "monthly";
  nextRenewal: string;
};

/** Bookings land on the Giro. The depot is Finanzwerte only. */
export function marketplaceQaAccounts(): readonly MarketplaceQaAccountSpec[] {
  return [
    {
      slug: QA_MARKETPLACE_DEPOT_SLUG,
      name: "QA SYNTHETIC DEPOT",
      accountType: "bank_portfolio",
      yourValue: null,
      includeInTotal: false,
    },
    {
      slug: QA_MARKETPLACE_GIRO_SLUG,
      name: "QA SYNTHETIC GIRO",
      accountType: "bank_cash",
      yourValue: null,
      includeInTotal: false,
    },
    {
      slug: QA_MARKETPLACE_VEHICLE_SLUG,
      name: "QA SYNTHETIC AUTO",
      accountType: "vehicle",
      yourValue: "18000.00",
      includeInTotal: true,
    },
    {
      slug: QA_MARKETPLACE_VALUABLE_SLUG,
      name: "QA SYNTHETIC MUENZE",
      accountType: "valuable",
      yourValue: "900.00",
      includeInTotal: true,
    },
  ];
}

export function marketplaceQaHoldings(): readonly MarketplaceQaHoldingSpec[] {
  return [
    {
      symbol: "QASYNTH1",
      name: "QA SYNTHETIC ETF",
      assetClass: "etf",
      quantity: "12.00000000",
      lastPrice: "100.000000",
      marketValue: "1200.00",
    },
    {
      symbol: "QASYNTH2",
      name: "QA SYNTHETIC AKTIE",
      assetClass: "eu_equity",
      quantity: "8.00000000",
      lastPrice: "50.000000",
      marketValue: "400.00",
    },
  ];
}

export type MarketplaceQaLogbookBuySpec = {
  key: string;
  symbol: string;
  name: string;
  quantity: string;
  /** Positive EUR notional. Matches the holding's last price. */
  price: string;
  /** Positive EUR notional. Matches the holding's market value. */
  amount: string;
  /** Buy cash-flow sign: the same notional, negative. */
  amountEur: string;
  currency: "EUR";
  fxRate: "1";
  transactionDate: string;
  transactionType: "buy";
};

const LOGBOOK_BUY_PLAN = [
  {
    symbol: "QASYNTH1",
    key: "logbook-buy-qasynth1",
    transactionDate: "2026-08-15",
  },
  {
    symbol: "QASYNTH2",
    key: "logbook-buy-qasynth2",
    transactionDate: "2026-09-20",
  },
] as const;

/**
 * Portfolio logbook buys on QA SYNTHETIC DEPOT.
 * These are `transactions` rows, not `budget_transactions`.
 * Quantity and price come from `marketplaceQaHoldings()`.
 */
export function marketplaceQaLogbookBuys(): readonly MarketplaceQaLogbookBuySpec[] {
  const holdings = new Map(
    marketplaceQaHoldings().map((row) => [row.symbol, row]),
  );
  return LOGBOOK_BUY_PLAN.map((plan) => {
    const holding = holdings.get(plan.symbol);
    if (!holding) {
      throw new Error(`marketplace logbook buy missing holding ${plan.symbol}`);
    }
    return {
      key: plan.key,
      symbol: holding.symbol,
      name: holding.name,
      quantity: holding.quantity,
      price: holding.lastPrice,
      amount: holding.marketValue,
      amountEur: `-${holding.marketValue}`,
      currency: "EUR",
      fxRate: "1",
      transactionDate: plan.transactionDate,
      transactionType: "buy",
    };
  });
}

export function marketplaceQaTransactions(): readonly MarketplaceQaTransactionSpec[] {
  return [
    {
      key: "tx-1",
      date: "2026-08-03",
      payee: "QA SYNTHETIC REWE",
      amount: "86.40",
      flow: "expense",
      category: "Groceries",
    },
    {
      key: "tx-2",
      date: "2026-08-28",
      payee: "QA SYNTHETIC GEHALT",
      amount: "4200.00",
      flow: "income",
      category: "Salary — Full-time",
    },
    {
      key: "tx-3",
      date: "2026-09-04",
      payee: "QA SYNTHETIC MÜLLER",
      amount: "42.15",
      flow: "expense",
      category: "Groceries",
    },
    {
      key: "tx-4",
      date: "2026-09-12",
      payee: "QA SYNTHETIC BAHN",
      amount: "49.00",
      flow: "expense",
      category: "Transport",
    },
    {
      key: "tx-5",
      date: "2026-10-01",
      payee: "QA SYNTHETIC MIETE",
      amount: "1350.00",
      flow: "expense",
      category: "Rent",
    },
    {
      key: "tx-6",
      date: "2026-10-06",
      payee: "QA SYNTHETIC STROM",
      amount: "89.00",
      flow: "expense",
      category: "Utilities",
    },
  ];
}

export function marketplaceQaRules(): readonly MarketplaceQaRuleSpec[] {
  return [
    {
      payeeContains: "QA SYNTHETIC REWE",
      displayPayee: "QA SYNTHETIC REWE",
      normalizedPattern: "qa-synthetic-marketplace rewe",
      category: "Groceries",
      flow: "expense",
    },
    {
      payeeContains: "QA SYNTHETIC GEHALT",
      displayPayee: "QA SYNTHETIC GEHALT",
      normalizedPattern: "qa-synthetic-marketplace gehalt",
      category: "Salary — Full-time",
      flow: "income",
    },
  ];
}

export function marketplaceQaContracts(): readonly MarketplaceQaContractSpec[] {
  return [
    {
      displayName: "QA SYNTHETIC STROM",
      category: "Utilities",
      lastAmount: "89.00",
      cadence: "monthly",
      nextRenewal: "2026-11-01",
    },
    {
      displayName: "QA SYNTHETIC MIETE",
      category: "Rent",
      lastAmount: "1350.00",
      cadence: "monthly",
      nextRenewal: "2026-11-01",
    },
  ];
}

/**
 * Planned and actual amounts from the German-family builder, limited to the
 * three-month slice. Notes are replaced with the seed marker so undo can
 * find them and so the fictional family notes are not stored.
 */
export function marketplaceQaBudgetEntries(): BudgetSeedRow[] {
  const months = new Set(
    QA_MARKETPLACE_SLICE.map((month) => `${month.year}-${month.month}`),
  );
  return buildGermanFamilyBudgetSeed({
    closedThroughYear: 2026,
    closedThroughMonth: 10,
  })
    .filter((row) => months.has(`${row.year}-${row.month}`))
    .filter((row) => !isArt9ExcludedCategory(row.category))
    .map((row) => ({ ...row, notes: QA_MARKETPLACE_NOTE }));
}
