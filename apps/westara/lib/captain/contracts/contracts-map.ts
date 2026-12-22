import "server-only";

import { budgetTxNum } from "@/lib/captain/budget/budget-transactions-map-shared";
import { contractAmountAfterEvidence } from "@/lib/captain/contracts/contracts-evidence-shared";
import {
  type ContractEvidenceBooking,
  coerceStoredContractCadence,
  coerceStoredContractStatus,
  type HouseholdContractRow,
  isContractKind,
  isContractSource,
  isHiddenContractField,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import {
  loadHouseholdBookDekMap,
  loadUserBookHouseholdIdMap,
  revealBookField,
} from "@/lib/captain/crypto/household-envelope";
import type { householdContracts } from "@/lib/db/domain-schema";

export function contractNum(
  value: string | number | null | undefined,
): number | null {
  return budgetTxNum(value);
}

export function contractIsoDate(
  value: string | Date | null | undefined,
): string | null {
  if (value == null) return null;
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

export async function mapContractRows(
  rows: Array<typeof householdContracts.$inferSelect>,
  evidence: Map<string, ContractEvidenceBooking[]>,
): Promise<HouseholdContractRow[]> {
  const householdIds = await loadUserBookHouseholdIdMap(
    rows.map((row) => row.userId),
  );
  const deks = await loadHouseholdBookDekMap([...householdIds.values()]);
  return rows.map((row) => {
    const householdId = householdIds.get(row.userId) ?? "";
    const dek = householdId ? (deks.get(householdId) ?? null) : null;
    const revealedCustomer =
      row.customerNumber && householdId
        ? revealBookField(row.customerNumber, dek, householdId)
        : row.customerNumber;
    const revealedNotes =
      row.notes && householdId
        ? revealBookField(row.notes, dek, householdId)
        : row.notes;
    const revealedName =
      row.displayName && householdId
        ? revealBookField(row.displayName, dek, householdId)
        : row.displayName;
    const bookings = evidence.get(row.id) ?? [];
    return {
      id: row.id,
      userId: row.userId,
      displayName: visibleContractName(revealedName, ""),
      category: row.category,
      lastAmount: contractAmountAfterEvidence({
        stored: contractNum(row.lastAmount),
        evidence: bookings,
      }),
      currency: row.currency,
      cadence: coerceStoredContractCadence(row.cadence),
      source: isContractSource(row.source) ? row.source : "user",
      confidence: contractNum(row.confidence),
      status: coerceStoredContractStatus(row.status),
      rejectKey: row.rejectKey,
      kind: row.kind && isContractKind(row.kind) ? row.kind : null,
      startDate: contractIsoDate(row.startDate),
      minimumTermUntil: contractIsoDate(row.minimumTermUntil),
      noticePeriodDays: row.noticePeriodDays,
      noticeBy: contractIsoDate(row.noticeBy),
      nextRenewal: contractIsoDate(row.nextRenewal),
      hasCustomerNumber: Boolean(revealedCustomer?.trim()),
      paymentAccountId: row.paymentAccountId,
      linkedLoanAccountId: row.linkedLoanAccountId,
      notes:
        revealedNotes && !isHiddenContractField(revealedNotes)
          ? revealedNotes
          : null,
      monthlyEquivalent: contractNum(row.monthlyEquivalent),
      evidenceTransactionIds: bookings.map((item) => item.id),
      evidenceBookings: bookings,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export function stripContractSecretsForAsk(
  rows: readonly HouseholdContractRow[],
): Array<
  Omit<HouseholdContractRow, "hasCustomerNumber" | "notes"> & {
    hasCustomerNumber?: never;
    notes?: never;
  }
> {
  return rows.map((row) => {
    const { hasCustomerNumber: _hidden, notes: _notes, ...rest } = row;
    return rest;
  });
}
