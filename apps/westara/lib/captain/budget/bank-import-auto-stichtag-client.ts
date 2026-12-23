/**
 * Client side of the auto-Stichtag: Undo POSTs the previous snapshot from
 * the save response back to /api/import/cash (response-only, nothing stored).
 */

import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { decideBankImportAutoStichtag } from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import {
  applyBankImportFleetCashSnapshot,
  type BankImportFleetCashEligibility,
} from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import type { StatementIntegrityStatus } from "@/lib/captain/budget/budget-statement-integrity-shared";
import type { CashSnapshotUndoBody } from "@/lib/captain/import/cash-snapshot-undo-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type BankImportAutoStichtagUndoResult =
  | { ok: true }
  /** changed: the balance moved since the import; error: network / other. */
  | { ok: false; reason: "changed" | "error" };

export async function undoBankImportAutoStichtag(
  input: CashSnapshotUndoBody,
): Promise<BankImportAutoStichtagUndoResult> {
  try {
    const body = await captainFetchJson<{ ok?: boolean }>(
      withHouseholdPersonQuery("/api/import/cash"),
      { method: "POST", body: JSON.stringify({ undo: input }) },
    );
    return body.ok ? { ok: true } : { ok: false, reason: "error" };
  } catch (err) {
    if (
      err instanceof CaptainFetchError &&
      err.status === 409 &&
      err.code === "undoChanged"
    ) {
      return { ok: false, reason: "changed" };
    }
    return { ok: false, reason: "error" };
  }
}

export type BankImportAutoStichtagApplied = {
  accountId: string;
  balanceEur: number;
  asOfDate: string;
  previous: CashSnapshotUndoBody["previous"];
  /** Server-signed; without it no Undo is offered (fail closed). */
  undoToken?: string;
};

/** Decide, then write the auto-Stichtag (no force). Null when it did not run. */
export async function runBankImportAutoStichtag(input: {
  mayRun: boolean;
  accountId: string | null | undefined;
  eligibility: BankImportFleetCashEligibility;
  fileStatus: StatementIntegrityStatus | null | undefined;
  periodEnd: string | null | undefined;
  storedOpeningAsOf: string | null | undefined;
  switchIntentionallyOff: boolean;
  statementCardSlips: boolean;
  notes: string;
  statementIban?: string | null;
}): Promise<BankImportAutoStichtagApplied | null> {
  if (!input.mayRun || !input.accountId) return null;
  const decision = decideBankImportAutoStichtag(input);
  if (!decision.advance) return null;
  const res = await applyBankImportFleetCashSnapshot({
    accountId: input.accountId,
    balanceEur: decision.closing,
    asOfDate: decision.asOfDate,
    notes: input.notes,
    statementIban: input.statementIban,
  });
  if (!res.ok) return null;
  return {
    accountId: input.accountId,
    balanceEur: decision.closing,
    asOfDate: decision.asOfDate,
    previous: res.previous ?? null,
    undoToken: res.undoToken,
  };
}
