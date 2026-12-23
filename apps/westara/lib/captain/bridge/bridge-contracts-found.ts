import "server-only";

import type { BridgeContractsFound } from "@/lib/captain/bridge/bridge-contracts-found-shared";
import { convertOrOmit } from "@/lib/captain/contracts/contracts-committed";
import { yearlyPaymentFromLastSeen } from "@/lib/captain/contracts/contracts-committed-shared";
import {
  type ContractSuggestions,
  loadContractSuggestions,
} from "@/lib/captain/contracts/contracts-suggestions";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

function warn(error: unknown): void {
  logger.warn("bridge.contracts_found_failed", {
    message: error instanceof Error ? error.message : String(error),
  });
}

/** The overview stands without this card: a failed read leaves it out. */
export function startBridgeContractsFound(
  userId: string,
  personFilter: HouseholdPersonFilter,
): Promise<ContractSuggestions | null> {
  return loadContractSuggestions(userId, personFilter).catch((error) => {
    warn(error);
    return null;
  });
}

/** A month of each suggestion, by the same rule as „Fixkosten im Monat“. */
export async function finishBridgeContractsFound(
  suggestions: ContractSuggestions | null,
  baseCurrency: string,
): Promise<BridgeContractsFound | null> {
  if (!suggestions) return null;
  const { ownerId, rows, tooShort } = suggestions;
  const rates = await getFxRatesToBase(
    rows.map((row) => row.currency),
    baseCurrency,
  ).catch((error) => {
    warn(error);
    return new Map<string, number>();
  });
  return {
    ownerId,
    tooShort,
    rows: rows.map((row) => {
      const inBase = (amount: number | null) =>
        convertOrOmit(amount, row.currency, baseCurrency, rates);
      const yearly = yearlyPaymentFromLastSeen({
        cadence: row.cadence,
        lastSeenBase: inBase(row.lastAmount),
        monthlyEquivalentBase: inBase(row.monthlyEquivalent),
      });
      return { row, monthly: yearly == null ? null : yearly / 12 };
    }),
  };
}
