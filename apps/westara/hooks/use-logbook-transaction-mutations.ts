"use client";

import { type FormEvent, useState } from "react";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useInstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { useUndoStack } from "@/hooks/use-undo-stack";
import {
  CaptainFetchError,
  captainFetchJson,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import { isFiatLedgerAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import { logbookRowToCreateBody } from "@/lib/captain/logbook/logbook-undo-shared";
import type {
  InstrumentSetupInlineIssue,
  InstrumentSetupValues,
} from "@/lib/captain/pricing/instrument-shared";
import {
  buildLogbookTransactionPayload,
  type LogbookFormValues,
  prepareLogbookSubmitValues,
} from "@/lib/captain/reports/logbook-form-shared";
import { mergeLogbookSaveBodyWithInstrument } from "@/lib/captain/reports/logbook-instrument-attach-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

function logbookTxUrl(id?: string): string {
  return withHouseholdPersonQuery(
    id ? `/api/logbook/transactions/${id}` : "/api/logbook/transactions",
  );
}

export type LogbookDuplicateMatch = {
  id: string;
  symbol: string;
  transactionType: string;
  transactionDate: string;
  quantity: number;
  hasImportHash: boolean;
};

export type UseLogbookTransactionMutationsInput = {
  values: LogbookFormValues;
  selectedAccountType: string | null | undefined;
  /** `btc_wallet` chain. Blank stays SHA-256 / BTC. */
  selectedAccountNetwork?: string | null;
  portfolioBase: string;
  isCreate: boolean;
  isBtcExchangeOpening: boolean;
  transaction: LogbookRow | null;
  needsInstrumentSetup: boolean;
  instrumentSetup: InstrumentSetupValues;
  normalizedSymbol: string;
  onCreated: (transaction: LogbookRow) => void;
  onUpdated: (transaction: LogbookRow) => void;
  onDeleted: (transactionId: string) => void;
  onOpenChange: (open: boolean) => void;
  /** Surface instrument validation next to Kurs-Listing (and toast). */
  onInstrumentIssue?: (issue: InstrumentSetupInlineIssue | null) => void;
};

/**
 * Create / update / copy / delete + duplicate confirm for the logbook trade sheet.
 * Payload assembly is pure ({@link mergeLogbookSaveBodyWithInstrument}).
 */
export function useLogbookTransactionMutations(
  input: UseLogbookTransactionMutationsInput,
) {
  const logbookCopy = useLogbookCopy();
  const setupCopy = useInstrumentSetupCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const { push } = useUndoStack();
  const cashBooking = isFiatLedgerAccountType(input.selectedAccountType);
  const toastCopy = logbookCopy.form.toast;
  const outcome = {
    failedCreate: cashBooking
      ? toastCopy.failedCreateBooking
      : toastCopy.failedCreate,
    failedUpdate: cashBooking
      ? toastCopy.failedUpdateBooking
      : toastCopy.failedUpdate,
    failedCopy: cashBooking
      ? toastCopy.failedCopyBooking
      : toastCopy.failedCopy,
    couldNotCopy: cashBooking
      ? toastCopy.couldNotCopyBooking
      : toastCopy.couldNotCopy,
    couldNotDelete: cashBooking
      ? toastCopy.couldNotDeleteBooking
      : toastCopy.couldNotDelete,
    undoAdded: cashBooking ? toastCopy.bookingAdded : null,
    undoUpdated: cashBooking ? toastCopy.bookingUpdated : null,
    undoCopied: cashBooking ? toastCopy.bookingCopied : null,
    undoRemoved: cashBooking ? toastCopy.bookingRemoved : null,
  };

  const [saving, setSaving] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState<
    LogbookDuplicateMatch[]
  >([]);
  const [pendingCreateBody, setPendingCreateBody] = useState<Record<
    string,
    unknown
  > | null>(null);

  function buildRequestBody(
    basePayload: Record<string, unknown>,
  ): Record<string, unknown> | null {
    const merged = mergeLogbookSaveBodyWithInstrument(basePayload, {
      attachInstrument: input.needsInstrumentSetup,
      instrumentSetup: input.instrumentSetup,
      normalizedSymbol: input.normalizedSymbol,
    });
    if (!merged.ok) {
      if (merged.reason === "instrument" && merged.issue) {
        input.onInstrumentIssue?.(merged.issue);
        toast.error(setupCopy.setupIssue(merged.issue));
      }
      return null;
    }
    input.onInstrumentIssue?.(null);
    return merged.body;
  }

  async function completeCreate(
    body: Record<string, unknown>,
  ): Promise<boolean> {
    const result = await captainFetchResult<{
      transaction?: LogbookRow;
      matches?: LogbookDuplicateMatch[];
      code?: string;
    }>(logbookTxUrl(), {
      method: "POST",
      body: JSON.stringify(body),
    });

    if (
      !result.ok &&
      result.status === 409 &&
      result.code === "POSSIBLE_DUPLICATE"
    ) {
      const raw = result.raw as { matches?: LogbookDuplicateMatch[] } | null;
      setDuplicateMatches(raw?.matches ?? []);
      setPendingCreateBody(body);
      setDuplicateDialogOpen(true);
      return false;
    }

    if (!result.ok) {
      toastCaptainError(
        logbookCopy.form.toast.couldNotSave,
        new CaptainFetchError(result.error, {
          status: result.status,
          code: result.code,
          requestId: result.requestId,
        }),
        {
          fallbackMessage: logbookCopy.form.toast.unknownError,
          networkMessage: logbookCopy.form.toast.networkError,
        },
      );
      return false;
    }
    if (!result.data.transaction) {
      toast.error(outcome.failedCreate);
      return false;
    }
    const created = result.data.transaction;
    input.onCreated(created);
    push({
      id: crypto.randomUUID(),
      label:
        outcome.undoAdded ??
        (created.symbol || logbookCopy.form.titles.fallbackTransaction),
      payload: created,
      undo: async () => {
        await captainFetchJson(logbookTxUrl(created.id), {
          method: "DELETE",
        });
        input.onDeleted(created.id);
      },
      redo: async () => {
        const redoData = await captainFetchJson<{
          transaction?: LogbookRow;
        }>(logbookTxUrl(), {
          method: "POST",
          body: JSON.stringify({ ...body, confirmDuplicate: true }),
        });
        if (redoData.transaction) input.onCreated(redoData.transaction);
      },
    });
    // Undo strip owns confirmation (no stacked success toast).
    setDuplicateDialogOpen(false);
    setPendingCreateBody(null);
    setDuplicateMatches([]);
    input.onOpenChange(false);
    return true;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitValues = prepareLogbookSubmitValues(
      input.values,
      input.selectedAccountType,
      input.portfolioBase,
      input.selectedAccountNetwork,
    );
    const built = buildLogbookTransactionPayload(submitValues, {
      accountType: input.selectedAccountType,
      baseCurrency: input.portfolioBase,
    });
    if (!built.ok) {
      toast.error(
        logbookCopy.form.validation.message(built.code, built.params),
      );
      return;
    }
    const body = buildRequestBody(built.payload);
    if (!body) return;

    await withBusy(setSaving, async () => {
      try {
        if (input.isCreate) {
          await completeCreate(body);
          return;
        }
        if (!input.transaction) return;
        const priorTransaction = input.transaction;
        const data = await captainFetchJson<{
          transaction?: LogbookRow;
        }>(logbookTxUrl(input.transaction.id), {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        if (!data.transaction) {
          toast.error(outcome.failedUpdate);
          return;
        }
        const updated = data.transaction;
        input.onUpdated(updated);
        push({
          id: crypto.randomUUID(),
          label: outcome.undoUpdated ?? `Edit ${priorTransaction.symbol}`,
          payload: { priorTransaction, updated },
          undo: async () => {
            const undoData = await captainFetchJson<{
              transaction?: LogbookRow;
            }>(logbookTxUrl(priorTransaction.id), {
              method: "PATCH",
              body: JSON.stringify(logbookRowToCreateBody(priorTransaction)),
            });
            if (undoData.transaction) input.onUpdated(undoData.transaction);
          },
          redo: async () => {
            input.onUpdated(updated);
          },
        });
        // Undo strip owns confirmation (no stacked success toast).
        input.onOpenChange(false);
      } catch (err) {
        toastCaptainError(logbookCopy.form.toast.couldNotSave, err, {
          fallbackMessage: logbookCopy.form.toast.unknownError,
          networkMessage: logbookCopy.form.toast.networkError,
        });
      }
    });
  }

  async function handleCopy() {
    const submitValues = prepareLogbookSubmitValues(
      input.values,
      input.selectedAccountType,
      input.portfolioBase,
      input.selectedAccountNetwork,
    );
    const built = buildLogbookTransactionPayload(submitValues, {
      accountType: input.selectedAccountType,
      baseCurrency: input.portfolioBase,
    });
    if (!built.ok) {
      toast.error(
        logbookCopy.form.validation.message(built.code, built.params),
      );
      return;
    }
    const body = buildRequestBody(built.payload);
    if (!body) return;
    await withBusy(setSaving, async () => {
      try {
        // Copy is intentionally a second similar row — skip near-duplicate guard.
        const data = await captainFetchJson<{ transaction?: LogbookRow }>(
          logbookTxUrl(),
          {
            method: "POST",
            body: JSON.stringify({ ...body, confirmDuplicate: true }),
          },
        );
        if (!data.transaction) {
          toast.error(outcome.failedCopy);
          return;
        }
        const copied = data.transaction;
        input.onCreated(copied);
        push({
          id: crypto.randomUUID(),
          label: outcome.undoCopied ?? `Copy ${copied.symbol}`,
          payload: copied,
          undo: async () => {
            await captainFetchJson(logbookTxUrl(copied.id), {
              method: "DELETE",
            });
            input.onDeleted(copied.id);
          },
          redo: async () => {
            const redoData = await captainFetchJson<{
              transaction?: LogbookRow;
            }>(logbookTxUrl(), {
              method: "POST",
              body: JSON.stringify(body),
            });
            if (redoData.transaction) input.onCreated(redoData.transaction);
          },
        });
        // Undo strip owns confirmation (no stacked success toast).
        input.onOpenChange(false);
      } catch (err) {
        toastCaptainError(outcome.couldNotCopy, err, {
          fallbackMessage: logbookCopy.form.toast.unknownError,
          networkMessage: logbookCopy.form.toast.networkError,
        });
      }
    });
  }

  async function handleDelete() {
    if (!input.transaction) return;
    const removed = input.transaction;
    await withBusy(setSaving, async () => {
      try {
        await captainFetchJson(logbookTxUrl(removed.id), {
          method: "DELETE",
        });
        input.onDeleted(removed.id);
        push({
          id: crypto.randomUUID(),
          label: outcome.undoRemoved ?? `Delete ${removed.symbol}`,
          payload: removed,
          undo: async () => {
            const undoData = await captainFetchJson<{
              transaction?: LogbookRow;
            }>(logbookTxUrl(), {
              method: "POST",
              body: JSON.stringify(logbookRowToCreateBody(removed)),
            });
            if (undoData.transaction) input.onCreated(undoData.transaction);
          },
          redo: async () => {
            await captainFetchJson(logbookTxUrl(removed.id), {
              method: "DELETE",
            });
            input.onDeleted(removed.id);
          },
        });
        // Undo strip owns confirmation (no stacked success toast).
        input.onOpenChange(false);
      } catch (err) {
        toastCaptainError(outcome.couldNotDelete, err, {
          fallbackMessage: logbookCopy.form.toast.unknownError,
          networkMessage: logbookCopy.form.toast.networkError,
        });
      }
    });
    setDeleteDialogOpen(false);
  }

  function confirmDuplicateCreate() {
    if (!pendingCreateBody) return;
    void withBusy(setSaving, async () => {
      await completeCreate({
        ...pendingCreateBody,
        confirmDuplicate: true,
      });
    });
  }

  return {
    saving,
    setSaving,
    deleteDialogOpen,
    setDeleteDialogOpen,
    duplicateDialogOpen,
    setDuplicateDialogOpen,
    duplicateMatches,
    setDuplicateMatches,
    pendingCreateBody,
    setPendingCreateBody,
    handleSubmit,
    handleCopy,
    handleDelete,
    confirmDuplicateCreate,
  };
}
