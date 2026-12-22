/**
 * Pure projections for the remaining MCP reads.
 *
 * Search and spending use the same booking rows as `list_transactions`.
 * Upcoming debits omit the renewal date. The cash-flow forecast is the
 * budget plan plus a typed contract debit, and it is not advice. The
 * savings figure is a flat pace with no interest.
 */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import { isContractCadence } from "@/lib/captain/contracts/contracts-shared";
import { contractNextDebitIso } from "@/lib/captain/contracts/contracts-table-shared";
import type {
  McpContractSource,
  McpTransactionProjection,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  mcpRecordHitsArt9,
  roundMcpAmount,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";

export const MCP_FORECAST_NOTE =
  "Forecast from the budget plan and typed contract debits. Not advice. Not a promise. No interest.";

export const MCP_FORECAST_NOTE_DE =
  "Prognose aus dem Budgetplan und eingetragenen Vertragsabbuchungen. Keine Beratung. Kein Versprechen. Keine Zinsen.";

export const MCP_SIMULATOR_NOTE =
  "Illustrative. The gap divided by the monthly amount, with no interest and no return. Not a transfer and not advice.";

export const MCP_SIMULATOR_NOTE_DE =
  "Nur zur Veranschaulichung. Die Lücke geteilt durch den Monatsbetrag, ohne Zinsen und ohne Rendite. Keine Überweisung und keine Beratung.";

export const MCP_CONTRACTS_OFF_NOTE =
  "Contracts are not on this plan, so upcoming debits are empty.";

export const MCP_CONTRACTS_OFF_NOTE_DE =
  "Verträge sind in diesem Tarif nicht enthalten, daher sind die nächsten Abbuchungen leer.";

export type McpSpendingGroup = "category" | "merchant" | "month";

export type McpSpendingBucket = {
  key: string;
  amount: number;
  count: number;
};

export function mcpTransactionMatchesQuery(
  row: Pick<McpTransactionProjection, "payee" | "category" | "accountName">,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return false;
  const haystack = [row.payee, row.category, row.accountName ?? ""]
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

/** Totals of already-shown bookings. A masked row is not in `rows`. */
export function projectMcpSpending(input: {
  rows: readonly McpTransactionProjection[];
  group: McpSpendingGroup;
  limit: number;
}): {
  buckets: McpSpendingBucket[];
  totalAmount: number;
  truncated: boolean;
  total: number;
} {
  const totals = new Map<string, { amount: number; count: number }>();
  for (const row of input.rows) {
    const key =
      input.group === "merchant"
        ? row.payee
        : input.group === "month"
          ? row.date.slice(0, 7)
          : row.category;
    const current = totals.get(key) ?? { amount: 0, count: 0 };
    current.amount += row.amount;
    current.count += 1;
    totals.set(key, current);
  }
  const buckets = [...totals.entries()]
    .map(([key, value]) => ({
      key,
      amount: roundMcpAmount(value.amount),
      count: value.count,
    }))
    .sort(
      (a, b) =>
        Math.abs(b.amount) - Math.abs(a.amount) || a.key.localeCompare(b.key),
    );
  const total = buckets.length;
  const limit = Math.max(0, input.limit);
  return {
    buckets: buckets.slice(0, limit),
    totalAmount: roundMcpAmount(
      buckets.reduce((sum, bucket) => sum + bucket.amount, 0),
    ),
    truncated: total > limit,
    total,
  };
}

export type McpUpcomingDebit = {
  id: string;
  name: string;
  cadence: string;
  amount: number | null;
  currency: string;
  /** Next debit from the cadence and linked bookings. Not a renewal date. */
  nextDebit: string | null;
  /** Typed notice-by. Null when the captain did not enter one. */
  noticeBy: string | null;
};

/**
 * Upcoming debits. A typed renewal is not a field. Art. 9 rows are dropped
 * and their amounts are not summed by the caller.
 */
export function projectMcpUpcomingDebits(
  rows: readonly McpContractSource[],
  todayIso: string,
): McpUpcomingDebit[] {
  const shown: McpUpcomingDebit[] = [];
  for (const row of rows) {
    if (
      row.status === "rejected" ||
      row.status === "paused" ||
      row.status === "ended" ||
      row.forceMask
    ) {
      continue;
    }
    if (
      mcpRecordHitsArt9([row.displayName, row.category, row.notes, row.kind])
    ) {
      continue;
    }
    const cadence = isContractCadence(row.cadence) ? row.cadence : "irregular";
    const name = redactIbanLikeTokens(row.displayName)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    shown.push({
      id: row.id,
      name: name || "Contract",
      cadence,
      amount:
        row.lastAmount == null || !Number.isFinite(row.lastAmount)
          ? null
          : roundMcpAmount(row.lastAmount),
      currency: row.currency,
      nextDebit: contractNextDebitIso(
        {
          cadence,
          nextRenewal: null,
          evidenceBookings: row.evidenceBookings ?? [],
        },
        todayIso,
      ),
      noticeBy: row.noticeBy,
    });
  }
  return shown;
}

function addIsoDay(iso: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1),
  );
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Every cadence step that falls in `months`, starting from `todayIso`.
 * A future renewal is not the anchor. Paused and ended predict nothing.
 */
export function mcpContractDebitMonths(input: {
  status: string;
  cadence: string;
  evidenceBookings?: readonly { date: string; amount: number }[];
  todayIso: string;
  months: readonly string[];
}): string[] {
  if (
    input.status === "rejected" ||
    input.status === "paused" ||
    input.status === "ended"
  ) {
    return [];
  }
  const last = input.months.at(-1);
  if (!last) return [];
  const cadence = isContractCadence(input.cadence)
    ? input.cadence
    : "irregular";
  const found: string[] = [];
  let cursor = input.todayIso;
  for (let step = 0; step < input.months.length + 2; step += 1) {
    const next = contractNextDebitIso(
      {
        cadence,
        nextRenewal: null,
        evidenceBookings: input.evidenceBookings ?? [],
      },
      cursor,
    );
    if (!next) break;
    const month = next.slice(0, 7);
    if (month > last) break;
    if (input.months.includes(month)) found.push(month);
    const after = addIsoDay(next);
    if (!after || after <= next) break;
    cursor = after;
  }
  return found;
}

export type McpForecastMonth = {
  month: string;
  plannedIncome: number;
  plannedExpense: number;
  scheduledDebits: number;
  /** Income minus planned expense minus scheduled debits. */
  net: number;
};

export function projectMcpCashflowForecast(input: {
  months: readonly string[];
  planned: readonly {
    month: string;
    flow: string;
    amount: number;
    category: string;
    notes?: string | null;
  }[];
  debits: readonly { month: string; amount: number }[];
}): McpForecastMonth[] {
  return input.months.map((month) => {
    let plannedIncome = 0;
    let plannedExpense = 0;
    for (const line of input.planned) {
      if (line.month !== month) continue;
      if (excludesFromBudgetTotals(line)) continue;
      if (mcpRecordHitsArt9([line.category, line.notes])) continue;
      if (line.flow === "income") plannedIncome += line.amount;
      else if (line.flow === "expense") plannedExpense += line.amount;
    }
    let scheduledDebits = 0;
    for (const debit of input.debits) {
      if (debit.month === month) scheduledDebits += debit.amount;
    }
    plannedIncome = roundMcpAmount(plannedIncome);
    plannedExpense = roundMcpAmount(plannedExpense);
    scheduledDebits = roundMcpAmount(scheduledDebits);
    return {
      month,
      plannedIncome,
      plannedExpense,
      scheduledDebits,
      net: roundMcpAmount(plannedIncome - plannedExpense - scheduledDebits),
    };
  });
}

export type McpSavingsSimulation = {
  targetAmount: number;
  currentAmount: number;
  monthlyContribution: number | null;
  gap: number;
  /** Whole months at the stated monthly amount. Null when there is no pace. */
  months: number | null;
  arrivalDate: string | null;
};

function addMonths(today: string, months: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1 + months, day));
  if (date.getUTCDate() !== day) date.setUTCDate(0);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Flat savings pace. No interest. A monthly amount of zero does not invent
 * an arrival date.
 */
export function simulateMcpSavingsPace(input: {
  targetAmount: number;
  currentAmount: number;
  monthlyContribution: number | null;
  today: string;
}): McpSavingsSimulation {
  const targetAmount = roundMcpAmount(Math.max(0, input.targetAmount));
  const currentAmount = roundMcpAmount(Math.max(0, input.currentAmount));
  const gap = roundMcpAmount(Math.max(0, targetAmount - currentAmount));
  const monthly =
    input.monthlyContribution == null || input.monthlyContribution <= 0
      ? null
      : roundMcpAmount(input.monthlyContribution);
  if (gap === 0) {
    return {
      targetAmount,
      currentAmount,
      monthlyContribution: monthly,
      gap,
      months: 0,
      arrivalDate: input.today,
    };
  }
  if (monthly == null) {
    return {
      targetAmount,
      currentAmount,
      monthlyContribution: null,
      gap,
      months: null,
      arrivalDate: null,
    };
  }
  const months = Math.ceil(gap / monthly);
  return {
    targetAmount,
    currentAmount,
    monthlyContribution: monthly,
    gap,
    months,
    arrivalDate: addMonths(input.today, months),
  };
}
