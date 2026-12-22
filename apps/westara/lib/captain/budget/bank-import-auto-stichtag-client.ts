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
  /** Server-signed; without it the toast shows no Undo (fail closed). */
  undoToken?: string;
};

export type BankImportAutoStichtagToastCopy = {
  title: string;
  detail: (amount: string, date: string) => string;
  correctedGap: (amount: string, date: string) => string;
  undo: string;
  undone: string;
  undoFailed: string;
  undoError: string;
};

/**
 * One toast after an auto-Stichtag: new balance + date, Undo. When the
 * balance check had found a gap, the detail says the balance was matched.
 */
export function showBankImportAutoStichtagToast(input: {
  applied: BankImportAutoStichtagApplied;
  parityGap: boolean;
  amountLabel: string;
  dateLabel: string;
  copy: BankImportAutoStichtagToastCopy;
  show: (
    model: {
      tone: "success";
      title: string;
      support: string;
      actionLabel?: string;
    },
    options: { duration: number; onAction: () => void },
  ) => void;
  notify: { success: (text: string) => void; error: (text: string) => void };
  onUndone?: () => void;
}): void {
  const { applied, copy } = input;
  const token = applied.undoToken;
  const support = input.parityGap
    ? copy.correctedGap(input.amountLabel, input.dateLabel)
    : copy.detail(input.amountLabel, input.dateLabel);
  input.show(
    {
      tone: "success",
      title: copy.title,
      support,
      actionLabel: token ? copy.undo : undefined,
    },
    {
      duration: 12_000,
      onAction: () => {
        if (!token) return;
        void undoBankImportAutoStichtag({
          accountId: applied.accountId,
          token,
          expected: {
            balanceEur: applied.balanceEur,
            asOfDate: applied.asOfDate,
          },
          previous: applied.previous,
        }).then((res) => {
          if (res.ok) {
            input.notify.success(copy.undone);
            input.onUndone?.();
          } else {
            input.notify.error(
              res.reason === "changed" ? copy.undoFailed : copy.undoError,
            );
          }
        });
      },
    },
  );
}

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
