import {
  type StandaloneLoanObligationRow,
  standaloneLoanRows,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import {
  type IlliquidLoanTipContract,
  type IlliquidLoanTipContractInput,
  type IlliquidLoanTipRule,
  indexLoanContracts,
} from "@/lib/captain/bridge/bridge-illiquid-loan-tip-shared";

export type StandaloneLoanTipAccount = StandaloneLoanObligationRow & {
  name: string;
  remainingPrincipalAsOf?: string | null;
  aisRemoteKind?: string | null;
};

export type StandaloneLoanTipLoan = {
  id: string;
  name: string;
  /** Signed Restschuld, the same number the Kredit line adds up. */
  remaining: number;
  /** ISO date. A bank statement loan has no typed as-of. */
  asOf: string | null;
  contracts: IlliquidLoanTipContract[];
};

export type StandaloneLoanTip = {
  loans: StandaloneLoanTipLoan[];
};

function manualLoanAsOf(
  row: Pick<
    StandaloneLoanTipAccount,
    "aisRemoteKind" | "remainingPrincipalAsOf"
  >,
): string | null {
  if (row.aisRemoteKind === "loan") return null;
  const raw = row.remainingPrincipalAsOf?.trim() ?? "";
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
}

/**
 * Kredite behind the Finanzierung row.
 * Same inclusion as `standaloneLoanObligations`, so the lines add up to that row.
 * A linked Sachwert loan stays on the Sachwerte sheet.
 */
export function bridgeStandaloneLoanTip(input: {
  accounts: readonly StandaloneLoanTipAccount[];
  contributingIlliquidIds: ReadonlySet<string>;
  contracts: readonly IlliquidLoanTipContractInput[];
  rules: readonly IlliquidLoanTipRule[];
}): StandaloneLoanTip | null {
  const included = standaloneLoanRows(
    input.accounts,
    input.contributingIlliquidIds,
  );
  if (included.length === 0) return null;
  const contractsByLoan = indexLoanContracts(
    input.accounts,
    input.contracts,
    input.rules,
  );
  return {
    loans: included.map((row) => ({
      id: row.id,
      name: row.name.trim(),
      remaining: row.totalValue,
      asOf: manualLoanAsOf(row),
      contracts: contractsByLoan.get(row.id) ?? [],
    })),
  };
}
