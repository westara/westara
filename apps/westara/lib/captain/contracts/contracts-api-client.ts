/** Browser fetch for household contracts. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { ContractScanSummary } from "@/lib/captain/contracts/contracts-scan-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import type {
  HouseholdContractPatchInput,
  HouseholdContractSeparatePriceInput,
} from "@/lib/validations/contracts";

export async function listHouseholdContractsClient(
  person?: string | null,
): Promise<HouseholdContractRow[]> {
  const url = withHouseholdPersonQuery("/api/contracts", person);
  const data = await captainFetchJson<{ rows: HouseholdContractRow[] }>(url);
  return data.rows;
}

export async function createHouseholdContractClient(
  body: Omit<HouseholdContractPatchInput, "status"> & { displayName: string },
  person?: string | null,
): Promise<HouseholdContractRow> {
  const url = withHouseholdPersonQuery("/api/contracts", person);
  const data = await captainFetchJson<{ row: HouseholdContractRow }>(url, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return data.row;
}

export async function patchHouseholdContractClient(
  id: string,
  body: HouseholdContractPatchInput,
  person?: string | null,
): Promise<HouseholdContractRow> {
  const url = withHouseholdPersonQuery(`/api/contracts/${id}`, person);
  const data = await captainFetchJson<{ row: HouseholdContractRow }>(url, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  return data.row;
}

export async function deleteHouseholdContractClient(
  id: string,
  person?: string | null,
): Promise<void> {
  const url = withHouseholdPersonQuery(`/api/contracts/${id}`, person);
  await captainFetchJson(url, { method: "DELETE" });
}

export async function scanHouseholdContractsClient(
  person?: string | null,
): Promise<{ rows: HouseholdContractRow[]; summary: ContractScanSummary }> {
  const url = withHouseholdPersonQuery("/api/contracts/scan", person);
  return captainFetchJson<{
    rows: HouseholdContractRow[];
    summary: ContractScanSummary;
  }>(url, { method: "POST" });
}

/** Confirms exactly these suggestions, all or none. */
export async function confirmHouseholdContractsClient(
  ids: readonly string[],
  person?: string | null,
): Promise<number> {
  const url = withHouseholdPersonQuery("/api/contracts/confirm", person);
  const data = await captainFetchJson<{ confirmed: number }>(url, {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
  return data.confirmed;
}

export async function markActualsContractClient(
  transactionId: string,
  unmark = false,
  person?: string | null,
  options?: { learnOnEdit?: boolean },
): Promise<{
  row: HouseholdContractRow | null;
  matchingUnlinkedCount: number;
}> {
  const url = withHouseholdPersonQuery("/api/contracts/from-actuals", person);
  const data = await captainFetchJson<{
    row: HouseholdContractRow | null;
    matchingUnlinkedCount?: number;
  }>(url, {
    method: "POST",
    body: JSON.stringify({
      transactionId,
      unmark,
      learnOnEdit: options?.learnOnEdit === true,
    }),
  });
  return {
    row: data.row,
    matchingUnlinkedCount: data.matchingUnlinkedCount ?? 0,
  };
}

export async function splitContractAmountClient(
  id: string,
  body: { amount: number; displayName: string; contractAmount?: number | null },
  person?: string | null,
): Promise<{ row: HouseholdContractRow; created: boolean }> {
  const url = withHouseholdPersonQuery(
    `/api/contracts/${id}/split-amount`,
    person,
  );
  const data = await captainFetchJson<{
    row: HouseholdContractRow;
    created?: boolean;
  }>(url, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return { row: data.row, created: data.created === true };
}

export async function separateContractPriceClient(
  id: string,
  body: HouseholdContractSeparatePriceInput,
  person?: string | null,
): Promise<HouseholdContractRow> {
  const url = withHouseholdPersonQuery(
    `/api/contracts/${id}/separate-price`,
    person,
  );
  const data = await captainFetchJson<{ row: HouseholdContractRow }>(url, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return data.row;
}

export async function splitHouseholdContractClient(
  id: string,
  person?: string | null,
): Promise<HouseholdContractRow> {
  const url = withHouseholdPersonQuery(`/api/contracts/${id}/split`, person);
  const data = await captainFetchJson<{ row: HouseholdContractRow }>(url, {
    method: "POST",
  });
  return data.row;
}
