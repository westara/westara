import "server-only";

import { and, inArray } from "drizzle-orm";
import {
  type BridgeAccountSummaryId,
  standaloneLoanRows,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import type {
  IlliquidLoanCadence,
  IlliquidLoanTip,
  IlliquidLoanTipAccount,
  IlliquidLoanTipContractInput,
  IlliquidLoanTipFootnote,
  IlliquidLoanTipRule,
} from "@/lib/captain/bridge/bridge-illiquid-loan-tip-shared";
import { bridgeIlliquidLoanTips } from "@/lib/captain/bridge/bridge-illiquid-loan-tip-shared";
import {
  bridgeStandaloneLoanTip,
  type StandaloneLoanTip,
  type StandaloneLoanTipAccount,
} from "@/lib/captain/bridge/bridge-standalone-loan-tip-shared";
import type { BridgeNetWorthScope } from "@/lib/captain/bridge/family-wealth-shared";
import {
  assertContractsFeature,
  getContractsEnabled,
} from "@/lib/captain/contracts/contracts-gate";
import { contractNum } from "@/lib/captain/contracts/contracts-map";
import {
  coerceStoredContractCadence,
  coerceStoredContractStatus,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import {
  loadHouseholdBookDekMap,
  loadUserBookHouseholdIdMap,
  revealBookField,
} from "@/lib/captain/crypto/household-envelope";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import { budgetRules, householdContracts } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

function convertOrOmit(
  amount: number | null,
  currency: string,
  base: string,
  rates: Map<string, number>,
): number | null {
  if (amount == null || !Number.isFinite(amount)) return null;
  const code = currency.trim().toUpperCase() || base;
  if (code === base) return amount;
  const rate = rates.get(code);
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return null;
  return amount * rate;
}

function ruleAmount(value: string | number | null | undefined): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function installment(
  lastBase: number | null,
  monthlyBase: number | null,
  cadence: IlliquidLoanCadence,
): { amount: number | null; cadence: IlliquidLoanCadence } {
  if (lastBase != null) return { amount: Math.abs(lastBase), cadence };
  if (monthlyBase != null) {
    return { amount: Math.abs(monthlyBase), cadence: "monthly" };
  }
  return { amount: null, cadence };
}

async function loadLinks(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  loanIds: readonly string[],
  baseCurrency: string,
): Promise<{
  contracts: IlliquidLoanTipContractInput[];
  rules: IlliquidLoanTipRule[];
}> {
  const empty = { contracts: [], rules: [] };
  if (loanIds.length === 0) return empty;
  if (!(await getContractsEnabled(actorUserId))) return empty;
  try {
    await assertContractsFeature(actorUserId);
  } catch {
    return empty;
  }

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return empty;

  const loaded = await withHouseholdLedgerDb(scope, async (db) => {
    const contractRows = await db
      .select({
        id: householdContracts.id,
        userId: householdContracts.userId,
        displayName: householdContracts.displayName,
        status: householdContracts.status,
        cadence: householdContracts.cadence,
        lastAmount: householdContracts.lastAmount,
        currency: householdContracts.currency,
        monthlyEquivalent: householdContracts.monthlyEquivalent,
        linkedLoanAccountId: householdContracts.linkedLoanAccountId,
        paymentAccountId: householdContracts.paymentAccountId,
      })
      .from(householdContracts)
      .where(
        and(
          ledgerUserIdPredicate(householdContracts.userId, scope.filterUserIds),
          inArray(householdContracts.linkedLoanAccountId, [...loanIds]),
        ),
      );
    if (contractRows.length === 0) {
      return { contractRows, ruleRows: [] };
    }
    const ruleRows = await db
      .select({
        id: budgetRules.id,
        payeeContains: budgetRules.payeeContains,
        displayPayee: budgetRules.displayPayee,
        amountMin: budgetRules.amountMin,
        amountMax: budgetRules.amountMax,
        priority: budgetRules.priority,
        flow: budgetRules.flow,
      })
      .from(budgetRules)
      .where(ledgerUserIdPredicate(budgetRules.userId, scope.filterUserIds));
    return { contractRows, ruleRows };
  });

  const householdIds = await loadUserBookHouseholdIdMap(
    loaded.contractRows.map((row) => row.userId),
  );
  const deks = await loadHouseholdBookDekMap([...householdIds.values()]);
  const currencies = new Set<string>([baseCurrency]);
  for (const row of loaded.contractRows) {
    currencies.add((row.currency ?? baseCurrency).trim().toUpperCase());
  }
  const rates = await getFxRatesToBase([...currencies], baseCurrency);

  const contracts: IlliquidLoanTipContractInput[] = [];
  for (const row of loaded.contractRows) {
    const loanAccountId = row.linkedLoanAccountId?.trim() || "";
    if (!loanAccountId) continue;
    const status = coerceStoredContractStatus(row.status);
    if (status !== "active" && status !== "paused") continue;
    const householdId = householdIds.get(row.userId) ?? "";
    const dek = householdId ? (deks.get(householdId) ?? null) : null;
    const revealed =
      row.displayName && householdId
        ? revealBookField(row.displayName, dek, householdId)
        : row.displayName;
    const cadence = coerceStoredContractCadence(row.cadence);
    const currency = (row.currency ?? baseCurrency).trim().toUpperCase();
    const priced = installment(
      convertOrOmit(contractNum(row.lastAmount), currency, baseCurrency, rates),
      convertOrOmit(
        contractNum(row.monthlyEquivalent),
        currency,
        baseCurrency,
        rates,
      ),
      cadence,
    );
    contracts.push({
      id: row.id,
      loanAccountId,
      name: visibleContractName(revealed, ""),
      status,
      cadence: priced.cadence,
      amount: priced.amount,
      paymentAccountId: row.paymentAccountId,
    });
  }

  const rules: IlliquidLoanTipRule[] = loaded.ruleRows.map((row) => ({
    id: row.id,
    payeeContains: row.payeeContains,
    displayPayee: row.displayPayee,
    amountMin: ruleAmount(row.amountMin),
    amountMax: ruleAmount(row.amountMax),
    priority: row.priority,
    flow: row.flow === "income" ? "income" : "expense",
  }));

  return { contracts, rules: contracts.length > 0 ? rules : [] };
}

/**
 * Sachwerte loan sheet for Übersicht. Household and Anlagen omit the rows,
 * so they skip the read. A contracts outage still leaves the Restschuld math.
 */
export async function loadBridgeIlliquidLoanTips(input: {
  actorUserId: string;
  personFilter: HouseholdPersonFilter;
  scope: BridgeNetWorthScope;
  baseCurrency: string;
  footnotes: readonly IlliquidLoanTipFootnote[];
  accounts: readonly IlliquidLoanTipAccount[];
}): Promise<Partial<Record<BridgeAccountSummaryId, IlliquidLoanTip>>> {
  if (input.scope !== "unified") return {};
  const accountsById = new Map(input.accounts.map((row) => [row.id, row]));
  const loanIds = [
    ...new Set(
      input.footnotes.flatMap((note) => {
        if (!note.linkedLoan) return [];
        const loanId = accountsById
          .get(note.accountId)
          ?.linkedLoanAccountId?.trim();
        return loanId ? [loanId] : [];
      }),
    ),
  ];
  if (loanIds.length === 0) return {};

  let contracts: IlliquidLoanTipContractInput[] = [];
  let rules: IlliquidLoanTipRule[] = [];
  try {
    const links = await loadLinks(
      input.actorUserId,
      input.personFilter,
      loanIds,
      input.baseCurrency,
    );
    contracts = links.contracts;
    rules = links.rules;
  } catch {
    contracts = [];
    rules = [];
  }

  return bridgeIlliquidLoanTips({
    footnotes: input.footnotes,
    accounts: input.accounts,
    contracts,
    rules,
  });
}

/**
 * Finanzierung sheet for the Kredit row. Anlagen hides that sleeve.
 * A contracts outage still lists the Restschuld lines.
 */
export async function loadBridgeStandaloneLoanTip(input: {
  actorUserId: string;
  personFilter: HouseholdPersonFilter;
  scope: BridgeNetWorthScope;
  baseCurrency: string;
  accounts: readonly StandaloneLoanTipAccount[];
  contributingIlliquidIds: ReadonlySet<string>;
}): Promise<StandaloneLoanTip | null> {
  if (input.scope === "portfolio") return null;
  const included = standaloneLoanRows(
    input.accounts,
    input.contributingIlliquidIds,
  );
  if (included.length === 0) return null;

  let contracts: IlliquidLoanTipContractInput[] = [];
  let rules: IlliquidLoanTipRule[] = [];
  try {
    const links = await loadLinks(
      input.actorUserId,
      input.personFilter,
      included.map((row) => row.id),
      input.baseCurrency,
    );
    contracts = links.contracts;
    rules = links.rules;
  } catch {
    contracts = [];
    rules = [];
  }

  return bridgeStandaloneLoanTip({
    accounts: input.accounts,
    contributingIlliquidIds: input.contributingIlliquidIds,
    contracts,
    rules,
  });
}
