/** Visible-on-screen redaction + row caps for Ask Westara read tools. */

import type { ActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetRulesAnalytics } from "@/lib/captain/budget/budget-rules-analytics-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import type { BudgetCategoryBreakdown } from "@/lib/captain/budget/budget-shared";
import { budgetSplitAskVisibleFields } from "@/lib/captain/budget/budget-split-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { isHoldingCashBucket } from "@/lib/captain/holdings/holding-bucket-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-row-shared";
import { redactIbansForAi } from "@/lib/observability/pii-redact-shared";

export const AI_QUERY_ACTUALS_MAX = 40;
export const AI_QUERY_VARIANCE_MAX = 40;
export const AI_QUERY_HOLDINGS_MAX = 25;
export const AI_QUERY_LOGBOOK_MAX = 20;
export const AI_QUERY_CASH_MAX = 20;
export const AI_QUERY_RULES_MAX = 20;

/** Bare digit runs that look like account numbers, not amounts or years. */
const LONG_ACCOUNT_DIGITS = /\b\d{10,}\b/g;

/** 8+ digit account or bank codes written next to KTO, Konto, or BLZ. */
const LABELED_ACCOUNT_DIGITS =
  /(\b(?:KTO|Konto|BLZ)\b[\s:]{0,4})(\d{8,}\b)|\b(\d{8,})([\s:]{0,4}\b(?:KTO|Konto|BLZ)\b)/gi;

const REDACTED_ACCOUNT = "[account]";

export function redactIbanLikeTokens(text: string): string {
  if (!text) return text;
  // Valid IBANs + near-IBANs (typos, length ±1), bounded; see pii-redact-shared.
  return redactIbansForAi(text, REDACTED_ACCOUNT)
    .replace(LONG_ACCOUNT_DIGITS, REDACTED_ACCOUNT)
    .replace(
      LABELED_ACCOUNT_DIGITS,
      (
        _match,
        label: string | undefined,
        _digits,
        _digits2,
        labelAfter: string | undefined,
      ) =>
        label
          ? `${label}${REDACTED_ACCOUNT}`
          : `${REDACTED_ACCOUNT}${labelAfter ?? ""}`,
    );
}

export function capRows<T>(
  rows: readonly T[],
  limit: number,
): { rows: T[]; truncated: boolean; total: number } {
  const total = rows.length;
  const max = Math.max(0, limit);
  if (total <= max) {
    return { rows: [...rows], truncated: false, total };
  }
  return { rows: rows.slice(0, max), truncated: true, total };
}

export type QueryActualsVisibleRow = {
  date: string;
  payee: string;
  amount: number;
  category: string;
  accountName: string | null;
  accountLast4: string | null;
  /** Present on identity-with-legs — leftover category is not projected. */
  splitPartCount?: number;
};

export type QueryActualsAccount = {
  id: string;
  name: string;
  ibanLast4?: string | null;
};

export type QueryActualsOutput = {
  year: number;
  month: number;
  truncated: boolean;
  total: number;
  rows: QueryActualsVisibleRow[];
  /** Confirm-first recategorize preview — UI only; never auto-applied. */
  proposal?: ActionProposal;
  samples?: {
    id: string;
    date: string;
    payee: string;
    amount: number;
  }[];
};

export function projectQueryActuals(input: {
  rows: readonly Pick<
    BudgetTransactionRow,
    | "date"
    | "payee"
    | "amount"
    | "category"
    | "accountId"
    | "splitRole"
    | "splitLegCount"
  >[];
  accounts: readonly QueryActualsAccount[];
  year: number;
  month: number;
  limit?: number;
}): QueryActualsOutput {
  const nameById = new Map(
    input.accounts.map((account) => [
      account.id,
      {
        name: redactIbanLikeTokens(account.name),
        last4: account.ibanLast4?.trim() || null,
      },
    ]),
  );
  const projected: QueryActualsVisibleRow[] = input.rows.map((row) => {
    const account = row.accountId ? nameById.get(row.accountId) : undefined;
    const split = budgetSplitAskVisibleFields(row);
    return {
      date: row.date,
      payee: redactIbanLikeTokens(row.payee),
      amount: row.amount,
      category: split.category,
      accountName: account?.name ?? null,
      accountLast4: account?.last4 ?? null,
      ...(split.splitPartCount != null
        ? { splitPartCount: split.splitPartCount }
        : {}),
    };
  });
  const capped = capRows(projected, input.limit ?? AI_QUERY_ACTUALS_MAX);
  return {
    year: input.year,
    month: input.month,
    truncated: capped.truncated,
    total: capped.total,
    rows: capped.rows,
  };
}

export type QueryBudgetVarianceRow = {
  category: string;
  flow: BudgetFlow;
  planned: number;
  actual: number;
  variance: number;
};

export type QueryBudgetVarianceOutput = {
  year: number;
  month: number;
  truncated: boolean;
  total: number;
  rows: QueryBudgetVarianceRow[];
  /** Confirm-first envelope preview — UI only; never auto-applied. */
  proposal?: ActionProposal;
  samples?: {
    id: string;
    date: string;
    payee: string;
    amount: number;
  }[];
};

export function projectQueryBudgetVariance(input: {
  breakdown: readonly BudgetCategoryBreakdown[];
  year: number;
  month: number;
  limit?: number;
}): QueryBudgetVarianceOutput {
  const projected: QueryBudgetVarianceRow[] = input.breakdown
    .map((row) => ({
      category: row.category,
      flow: row.flow,
      planned: row.planned,
      actual: row.actual,
      variance: row.variance,
    }))
    .toSorted((a, b) => Math.abs(b.variance) - Math.abs(a.variance));
  const capped = capRows(projected, input.limit ?? AI_QUERY_VARIANCE_MAX);
  return {
    year: input.year,
    month: input.month,
    truncated: capped.truncated,
    total: capped.total,
    rows: capped.rows,
  };
}

export type QueryHoldingsVisibleRow = {
  symbol: string;
  assetClass: string;
  weightPct: number | null;
  marketValue: number | null;
  dayChangePct: number | null;
  avgCost: number | null;
  accountName: string;
};

export type QueryHoldingsOutput = {
  truncated: boolean;
  total: number;
  rows: QueryHoldingsVisibleRow[];
  proposal?: ActionProposal;
  samples?: {
    id: string;
    date: string;
    payee: string;
    amount: number;
  }[];
};

function isCashHolding(
  row: Pick<FleetRow, "symbol" | "assetClass" | "accountType">,
): boolean {
  return isHoldingCashBucket(row);
}

export function projectQueryHoldings(
  rows: readonly FleetRow[],
  limit = AI_QUERY_HOLDINGS_MAX,
  options?: { includeAvgCost?: boolean },
): QueryHoldingsOutput {
  const includeAvgCost = options?.includeAvgCost !== false;
  const holdings: QueryHoldingsVisibleRow[] = [];
  for (const row of rows) {
    if (isCashHolding(row)) continue;
    holdings.push({
      symbol: row.symbol,
      assetClass: row.assetClass,
      weightPct: row.weightPct,
      marketValue: row.marketValue,
      dayChangePct: row.dayChangePct,
      avgCost: includeAvgCost ? row.avgCost : null,
      accountName: redactIbanLikeTokens(row.accountName),
    });
  }
  holdings.sort((a, b) => (b.weightPct ?? 0) - (a.weightPct ?? 0));
  const capped = capRows(holdings, limit);
  return {
    truncated: capped.truncated,
    total: capped.total,
    rows: capped.rows,
  };
}

export type QueryLogbookVisibleRow = {
  date: string;
  type: string;
  symbol: string;
  quantity: number;
  price: number | null;
  amountEur: number;
  accountName: string;
  realizedNetEur: number | null;
};

export type QueryLogbookOutput = {
  truncated: boolean;
  total: number;
  rows: QueryLogbookVisibleRow[];
};

export function projectQueryLogbook(input: {
  rows: readonly LogbookRow[];
  symbol?: string | null;
  month?: number | null;
  limit?: number;
}): QueryLogbookOutput {
  const symbol = input.symbol?.trim().toUpperCase() || null;
  const month = input.month ?? null;
  const filtered = input.rows.filter((row) => {
    if (symbol && row.symbol.trim().toUpperCase() !== symbol) return false;
    if (month != null) {
      const m = Number(row.transactionDate.slice(5, 7));
      if (m !== month) return false;
    }
    return true;
  });
  const projected: QueryLogbookVisibleRow[] = filtered.map((row) => ({
    date: row.transactionDate,
    type: row.transactionType,
    symbol: row.symbol,
    quantity: row.quantity,
    price: row.price,
    amountEur: row.amountEur,
    accountName: redactIbanLikeTokens(row.accountName),
    realizedNetEur: row.realizedPnl?.netEur ?? null,
  }));
  const capped = capRows(projected, input.limit ?? AI_QUERY_LOGBOOK_MAX);
  return {
    truncated: capped.truncated,
    total: capped.total,
    rows: capped.rows,
  };
}

export type QueryCashVisibleRow = {
  accountName: string;
  symbol: string;
  currency: string;
  marketValue: number | null;
  accountLast4: string | null;
};

export type QueryCashOutput = {
  truncated: boolean;
  total: number;
  rows: QueryCashVisibleRow[];
  /**
   * Signed cash still missing on booked Giro vs Logbook trades
   * (buy negative — booked cash is high until Wertpapierabrechnung).
   */
  unsettledCashDelta?: number;
  unsettledTradeCount?: number;
  proposal?: ActionProposal;
  samples?: {
    id: string;
    date: string;
    payee: string;
    amount: number;
  }[];
};

export function projectQueryCash(input: {
  rows: readonly FleetRow[];
  accounts?: readonly QueryActualsAccount[];
  limit?: number;
}): QueryCashOutput {
  const last4ByName = new Map(
    (input.accounts ?? []).map((account) => [
      account.name.trim().toLowerCase(),
      account.ibanLast4?.trim() || null,
    ]),
  );
  const cash: QueryCashVisibleRow[] = [];
  for (const row of input.rows) {
    if (!isCashHolding(row)) continue;
    cash.push({
      accountName: redactIbanLikeTokens(row.accountName),
      symbol: row.symbol,
      currency: row.currency,
      marketValue: row.marketValue,
      accountLast4:
        last4ByName.get(row.accountName.trim().toLowerCase()) ?? null,
    });
  }
  const capped = capRows(cash, input.limit ?? AI_QUERY_CASH_MAX);
  return {
    truncated: capped.truncated,
    total: capped.total,
    rows: capped.rows,
  };
}

export type QueryRulesVisibleRow = {
  id: string;
  category: string;
  flow: BudgetFlow;
  payeeContains: string;
};

export type QueryRulesOutput = {
  year: number;
  month: number;
  hitRatePct: number | null;
  ruleCount: number;
  truncated: boolean;
  total: number;
  rules: QueryRulesVisibleRow[];
};

export function projectQueryRules(input: {
  analytics: Pick<
    BudgetRulesAnalytics,
    "year" | "month" | "hitRatePct" | "ruleCount"
  >;
  rules: readonly Pick<
    BudgetRuleRow,
    "id" | "category" | "flow" | "payeeContains"
  >[];
  limit?: number;
}): QueryRulesOutput {
  const projected: QueryRulesVisibleRow[] = input.rules.map((rule) => ({
    id: rule.id,
    category: rule.category,
    flow: rule.flow,
    payeeContains: redactIbanLikeTokens(rule.payeeContains),
  }));
  const capped = capRows(projected, input.limit ?? AI_QUERY_RULES_MAX);
  return {
    year: input.analytics.year,
    month: input.analytics.month,
    hitRatePct: input.analytics.hitRatePct,
    ruleCount: input.analytics.ruleCount,
    truncated: capped.truncated,
    total: capped.total,
    rules: capped.rows,
  };
}

/** Redact IBAN-like tokens in a full xAI request (system + prompt) before send (Legal L-66). */
export function redactXaiOutbound<
  T extends { system?: string; prompt: string },
>(request: T): T {
  return {
    ...request,
    ...(request.system === undefined
      ? {}
      : { system: redactIbanLikeTokens(request.system) }),
    prompt: redactIbanLikeTokens(request.prompt),
  };
}
