import "server-only";

import { getBudgetRows } from "@/lib/captain/budget";
import {
  filterBudgetByYearMonth,
  summarizeMonthCashFlow,
} from "@/lib/captain/budget/budget-shared";
import {
  getContractsEnabled,
  listHouseholdContracts,
  stripContractSecretsForAsk,
} from "@/lib/captain/contracts/contracts";
import {
  buildContractsAskNotes,
  type ContractsAskScope,
  contractsAskPayload,
} from "@/lib/captain/contracts/contracts-ask-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function buildContractsAskSystemBlock(
  userId: string,
  personFilter: HouseholdPersonFilter,
  year: number,
  month: number,
): Promise<string> {
  const enabled = await getContractsEnabled(userId);
  if (!enabled) return "";
  try {
    const [rows, budgetRows] = await Promise.all([
      listHouseholdContracts(userId, personFilter),
      getBudgetRows(userId, personFilter),
    ]);
    const safe = stripContractSecretsForAsk(rows);
    const monthRows = filterBudgetByYearMonth(budgetRows, year, month);
    const cashFlow = summarizeMonthCashFlow(monthRows);
    const scope: ContractsAskScope = personFilter.kind;
    const notes = buildContractsAskNotes({
      scope,
      rows: safe,
      planExpenseAnnual: cashFlow.expensePlanned * 12,
      todayIso: new Date().toISOString().slice(0, 10),
    });
    const payload = contractsAskPayload(safe);
    return [...notes, JSON.stringify(payload)].join("\n");
  } catch {
    return "";
  }
}
