/**
 * Haushalt: the regular payments Westara found, waiting for a yes, or why it
 * found none yet. Client-safe model and the "later" cookie of this device.
 */

import type { ContractScanHistory } from "@/lib/captain/contracts/contracts-scan-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";

export type BridgeFoundContract = {
  row: HouseholdContractRow;
  /** A month of it in the reporting currency. Null: cannot be said. */
  monthly: number | null;
};

export type BridgeContractsFound = {
  /** Whose book the rows are in. */
  ownerId: string;
  rows: BridgeFoundContract[];
  /** No contract yet and too few days to find one. */
  tooShort: ContractScanHistory | null;
};

/** What the rows cost in a month. Null as soon as one row has no figure. */
export function foundContractsMonthly(
  rows: readonly BridgeFoundContract[],
): number | null {
  let sum = 0;
  for (const row of rows) {
    if (row.monthly == null) return null;
    sum += row.monthly;
  }
  return rows.length > 0 ? sum : null;
}

/** Device cookie: the server reads it, so a hidden card never flashes. */
export const CONTRACTS_LATER_COOKIE = "captain_contracts_later";

const ownerMark = (ownerId: string) => ownerId.slice(0, 8);

function newestSuggestion(rows: readonly BridgeFoundContract[]): number {
  return Math.max(0, ...rows.map(({ row }) => Date.parse(row.createdAt) || 0));
}

/** "Later" for what is on the card now, by the server's own times. */
export function contractsLaterValue(found: BridgeContractsFound): string {
  return `${ownerMark(found.ownerId)}.${newestSuggestion(found.rows)}`;
}

/** Put off, and nothing newer has turned up since. */
export function contractsPutOff(
  found: BridgeContractsFound,
  later: string | null | undefined,
): boolean {
  const [owner, at] = (later ?? "").split(".");
  if (owner !== ownerMark(found.ownerId)) return false;
  return newestSuggestion(found.rows) <= Number(at);
}
