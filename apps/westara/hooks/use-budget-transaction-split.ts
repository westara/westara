"use client";

import { useSession } from "next-auth/react";
import { useEffect, useMemo, useState } from "react";

import type { BudgetSplitEditorPartView } from "@/components/captain/budget/budget-transaction-split-fields";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useUndoStack } from "@/hooks/use-undo-stack";
import { bankBookingHeadline } from "@/lib/captain/budget/bank-booking-identity-shared";
import { isCashWithdrawalSplitSource } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  budgetCategoryOptionsForFlow,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import {
  commitAmazonReceiptClient,
  previewAmazonReceiptClient,
} from "@/lib/captain/budget/budget-receipt-client-shared";
import {
  type AmazonReceiptLineSnapshot,
  normalizeAmazonUnassignedMemo,
} from "@/lib/captain/budget/budget-receipt-match-shared";
import {
  getBudgetSplitGroupClient,
  splitBudgetTransactionClient,
  unsplitBudgetTransactionClient,
} from "@/lib/captain/budget/budget-split-client-shared";
import {
  applyEqualBudgetSplitDraft,
  type BudgetSplitLegDraft,
  budgetSplitActorCanWriteRow,
  budgetSplitCanStartNew,
  budgetSplitDefaultFirstPartCategory,
  budgetSplitDraftFromLegs,
  budgetSplitFilledParts,
  budgetSplitInitialDraft,
  budgetSplitLeaveDraftAllowed,
  budgetSplitOpeningDraft,
  buildBudgetSplitLegs,
  computeBudgetSplitRemainderEuros,
} from "@/lib/captain/budget/budget-split-shared";
import { patchBudgetTransactionClient } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { isBudgetTransactionTempId } from "@/lib/captain/budget/budget-transactions-shared";
import { captainHapticPulse } from "@/lib/captain/core/haptic-shared";
import { captainCelebrateSave } from "@/lib/captain/core/success-feedback-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { useCaptainActualsSplit } from "@/providers/captain-actuals-split-provider";

function partsFromDraft(
  parts: readonly {
    amount: number;
    category: string;
    notes?: string | null;
  }[],
  keys?: readonly string[],
): BudgetSplitEditorPartView[] {
  return parts.map((part, index) => ({
    key: keys?.[index] ?? crypto.randomUUID(),
    amount: part.amount > 0 ? formatBudgetMoneyInput(part.amount) : "",
    category: part.category,
    notes: part.notes ?? null,
  }));
}

function splitBodyFromDraft(draft: {
  editableParts: readonly BudgetSplitLegDraft[];
  remainderCategory: string;
  remainderNotes?: string | null;
}) {
  return {
    parts: draft.editableParts.map((part) => ({
      amount: part.amount,
      category: part.category,
      notes: part.notes ?? null,
    })),
    remainderCategory: draft.remainderCategory,
    remainderNotes: draft.remainderNotes ?? null,
    mode: "replace" as const,
  };
}

export function useBudgetTransactionSplit(input: {
  mode: "create" | "edit";
  transaction?: BudgetTransactionRow | null;
  identityCategory: string;
  person: string | null;
  onSaved: (
    row: BudgetTransactionRow,
    group?: { legs: readonly BudgetTransactionRow[] },
  ) => void;
  onOpenChange: (open: boolean) => void;
  onSuggestCategory?: (category: string) => void;
}) {
  const {
    mode,
    transaction,
    identityCategory,
    person,
    onSaved,
    onOpenChange,
    onSuggestCategory,
  } = input;
  const budgetCopy = useBudgetCopy();
  const { persistNewCategories } = useBudgetCustomCategories();
  const mini = budgetCopy.miniSheet;
  const { toastCaptainError } = useCaptainErrorToast();
  const { push } = useUndoStack();
  const { actualsSplitEnabled } = useCaptainActualsSplit();
  const { data: session } = useSession();
  const alreadySplit = transaction?.splitRole === "identity";
  const canStartSplit =
    mode === "edit" &&
    Boolean(transaction) &&
    !isBudgetTransactionTempId(transaction?.id ?? "") &&
    budgetSplitCanStartNew({
      enabled: actualsSplitEnabled,
      flow: transaction?.flow,
      transferPairId: transaction?.transferPairId,
      splitRole: transaction?.splitRole,
    }) &&
    budgetSplitActorCanWriteRow({
      actorUserId: session?.user?.id,
      rowUserId: transaction?.userId,
      person,
    });
  const [splitMode, setSplitMode] = useState(
    Boolean(alreadySplit && actualsSplitEnabled),
  );
  const [splitParts, setSplitParts] = useState<BudgetSplitEditorPartView[]>(
    () => {
      const first = budgetSplitDefaultFirstPartCategory(
        identityCategory,
        budgetCategoryOptionsForFlow("expense"),
      );
      return partsFromDraft(
        budgetSplitInitialDraft({
          identityCategory,
          firstPartCategory: first,
        }).editableParts,
      );
    },
  );
  const [remainderCategory, setRemainderCategory] = useState(identityCategory);
  const [remainderNotes, setRemainderNotes] = useState<string | null>(null);
  const [pendingReceiptLines, setPendingReceiptLines] = useState<
    AmazonReceiptLineSnapshot[] | null
  >(null);
  const [priorSplitLegs, setPriorSplitLegs] = useState<BudgetSplitLegDraft[]>(
    [],
  );
  const [savingSplit, setSavingSplit] = useState(false);
  const needsSplitHydrate =
    mode === "edit" &&
    Boolean(transaction) &&
    transaction?.splitRole === "identity" &&
    !isBudgetTransactionTempId(transaction?.id ?? "");
  const [splitHydrated, setSplitHydrated] = useState(!needsSplitHydrate);

  useEffect(() => {
    if (
      mode !== "edit" ||
      !transaction ||
      transaction.splitRole !== "identity" ||
      isBudgetTransactionTempId(transaction.id)
    ) {
      return;
    }
    let cancelled = false;
    void getBudgetSplitGroupClient(transaction.id, person)
      .then((group) => {
        if (cancelled) return;
        const drafts: BudgetSplitLegDraft[] = group.legs.map((leg) => ({
          amount: leg.amount,
          category: leg.category,
          notes: leg.notes,
        }));
        const editor = budgetSplitDraftFromLegs(drafts);
        if (!editor) {
          setSplitMode(false);
          toast.error(budgetCopy.toast.couldNotSave);
          return;
        }
        setPriorSplitLegs(drafts);
        setSplitParts(partsFromDraft(editor.editableParts));
        setRemainderCategory(editor.remainderCategory);
        setRemainderNotes(normalizeAmazonUnassignedMemo(editor.remainderNotes));
        setSplitHydrated(true);
      })
      .catch((error) => {
        if (cancelled) return;
        setSplitMode(false);
        toastCaptainError(budgetCopy.toast.couldNotSave, error);
      });
    return () => {
      cancelled = true;
    };
  }, [
    budgetCopy.toast.couldNotSave,
    mode,
    person,
    toastCaptainError,
    transaction,
  ]);

  const identityAmount = transaction?.amount ?? 0;
  const filledSplitParts = useMemo(
    () =>
      budgetSplitFilledParts(
        splitParts.map((part) => ({
          amount: parseBudgetMoneyInput(part.amount) ?? 0,
          category: part.category,
          notes: part.notes ?? null,
        })),
      ),
    [splitParts],
  );
  const remainderEuros = useMemo(
    () =>
      computeBudgetSplitRemainderEuros(
        identityAmount,
        filledSplitParts.map((part) => part.amount),
      ),
    [filledSplitParts, identityAmount],
  );
  const allowTransferRemainder = isCashWithdrawalSplitSource(
    transaction?.payee,
    transaction?.bankPayee,
  );
  const splitTransferBlocked = useMemo(() => {
    if (!splitMode || allowTransferRemainder) return false;
    if (
      (remainderEuros ?? 0) > 0 &&
      isBudgetAccountTransferCategory(remainderCategory)
    ) {
      return true;
    }
    return filledSplitParts.some((part) =>
      isBudgetAccountTransferCategory(part.category),
    );
  }, [
    allowTransferRemainder,
    filledSplitParts,
    remainderCategory,
    remainderEuros,
    splitMode,
  ]);
  const splitPreview = useMemo(
    () =>
      splitMode
        ? buildBudgetSplitLegs({
            identityAmount,
            editableParts: filledSplitParts,
            remainderCategory,
            remainderNotes,
            allowAccountTransfer: allowTransferRemainder,
          })
        : null,
    [
      filledSplitParts,
      identityAmount,
      remainderCategory,
      remainderNotes,
      splitMode,
      allowTransferRemainder,
    ],
  );
  const fieldsFrozen = Boolean(alreadySplit || splitMode);

  async function matchReceiptFile(file: File): Promise<void> {
    if (!transaction || isBudgetTransactionTempId(transaction.id)) return;
    const csvText = await file.text();
    const [proposal] = await previewAmazonReceiptClient(
      { csvText, identityId: transaction.id },
      person,
    );
    if (!proposal) return;
    setPendingReceiptLines(proposal.lines);
    if (proposal.kind === "recategorize") {
      onSuggestCategory?.(proposal.remainderCategory);
      await commitAmazonReceiptClient(
        { identityId: transaction.id, lines: proposal.lines },
        person,
      );
      toast.message(mini.receiptSingleCategory);
      return;
    }
    setSplitMode(true);
    setSplitParts(partsFromDraft(proposal.parts));
    setRemainderCategory(proposal.remainderCategory);
    setRemainderNotes(normalizeAmazonUnassignedMemo(proposal.remainderNotes));
    toast.message(mini.receiptMatched);
  }

  function enterSplitMode() {
    const draft = budgetSplitOpeningDraft(
      identityCategory,
      budgetCategoryOptionsForFlow("expense"),
      allowTransferRemainder,
    );
    setSplitParts(partsFromDraft(draft.editableParts));
    setRemainderCategory(draft.remainderCategory);
    setRemainderNotes(null);
    setSplitMode(true);
  }

  function leaveSplitMode() {
    if (!budgetSplitLeaveDraftAllowed(alreadySplit)) return;
    setPendingReceiptLines(null);
    setSplitMode(false);
  }

  function handleAddPart() {
    const nextCategory = budgetSplitDefaultFirstPartCategory(
      remainderCategory,
      budgetCategoryOptionsForFlow("expense"),
    );
    setSplitParts((current) => [
      ...current,
      { key: crypto.randomUUID(), amount: "", category: nextCategory },
    ]);
  }

  function handleEqualSplit() {
    const draft = applyEqualBudgetSplitDraft(identityAmount, {
      editableParts: splitParts.map((part) => ({
        amount: parseBudgetMoneyInput(part.amount) ?? 0,
        category: part.category,
        notes: part.notes ?? null,
      })),
      remainderCategory,
      remainderNotes,
    });
    if (!draft) return;
    setSplitParts(
      partsFromDraft(
        draft.editableParts,
        splitParts.map((part) => part.key),
      ),
    );
  }

  async function handleUnsplit() {
    if (!transaction || isBudgetTransactionTempId(transaction.id)) return;
    const prior = transaction;
    const priorLegs = priorSplitLegs;
    await withBusy(setSavingSplit, async () => {
      try {
        const row = await unsplitBudgetTransactionClient(prior.id, person);
        onSaved(row, { legs: [] });
        captainHapticPulse();
        if (priorLegs.length >= 2) {
          const editor = budgetSplitDraftFromLegs(priorLegs);
          push({
            id: crypto.randomUUID(),
            label: mini.splitUnsplit,
            payload: row,
            undo: async () => {
              if (!editor) return;
              const result = await splitBudgetTransactionClient(
                prior.id,
                splitBodyFromDraft(editor),
                person,
              );
              onSaved(result.identity, { legs: result.legs });
            },
            redo: async () => {
              const restored = await unsplitBudgetTransactionClient(
                prior.id,
                person,
              );
              onSaved(restored, { legs: [] });
            },
          });
        }
        onOpenChange(false);
      } catch (error) {
        toastCaptainError(budgetCopy.toast.couldNotSave, error);
      }
    });
  }

  async function saveSplit(identityLabels?: {
    payee: string;
    notes?: string | null;
  }): Promise<boolean> {
    if (
      !splitMode ||
      !transaction ||
      isBudgetTransactionTempId(transaction.id)
    ) {
      return false;
    }
    if (alreadySplit && !splitHydrated) {
      return true;
    }
    if (!splitPreview) {
      toast.error(
        remainderEuros == null
          ? mini.splitRemainderNegative
          : mini.splitNeedTwoParts,
      );
      return true;
    }
    await persistNewCategories([
      { label: remainderCategory, flow: "expense" },
      ...filledSplitParts.map((part) => ({
        label: part.category,
        flow: "expense" as const,
      })),
    ]);
    const prior = transaction;
    const priorDraft =
      alreadySplit && priorSplitLegs.length >= 2
        ? budgetSplitDraftFromLegs(priorSplitLegs)
        : null;
    const nextInput = {
      parts: filledSplitParts.map((part) => ({
        amount: part.amount,
        category: part.category,
        notes: part.notes ?? null,
      })),
      remainderCategory,
      remainderNotes,
      mode: "replace" as const,
    };
    const result = await splitBudgetTransactionClient(
      transaction.id,
      nextInput,
      person,
    );
    if (pendingReceiptLines?.length) {
      await commitAmazonReceiptClient(
        { identityId: prior.id, lines: pendingReceiptLines },
        person,
      );
      setPendingReceiptLines(null);
    }
    let identity = result.identity;
    const payeeChanged = Boolean(
      identityLabels && identityLabels.payee !== prior.payee,
    );
    const notesChanged = Boolean(
      identityLabels &&
        identityLabels.notes !== undefined &&
        (identityLabels.notes ?? null) !== (prior.notes ?? null),
    );
    const labelPatch = {
      ...(payeeChanged && identityLabels
        ? { payee: identityLabels.payee }
        : {}),
      ...(notesChanged && identityLabels
        ? { notes: identityLabels.notes }
        : {}),
    };
    if (payeeChanged || notesChanged) {
      identity = await patchBudgetTransactionClient(
        prior.id,
        labelPatch,
        person,
      );
    }
    onSaved(identity, { legs: result.legs });
    captainHapticPulse();
    push({
      id: crypto.randomUUID(),
      label: mini.undoEditLabel(
        bankBookingHeadline(prior.payee) || prior.category,
      ),
      payload: result,
      undo: async () => {
        if (priorDraft) {
          const restoredGroup = await splitBudgetTransactionClient(
            prior.id,
            splitBodyFromDraft(priorDraft),
            person,
          );
          let restored = restoredGroup.identity;
          if (payeeChanged || notesChanged) {
            restored = await patchBudgetTransactionClient(
              prior.id,
              {
                ...(payeeChanged ? { payee: prior.payee } : {}),
                ...(notesChanged ? { notes: prior.notes } : {}),
              },
              person,
            );
          }
          onSaved(restored, { legs: restoredGroup.legs });
          return;
        }
        let restored = await unsplitBudgetTransactionClient(prior.id, person);
        if (payeeChanged || notesChanged) {
          restored = await patchBudgetTransactionClient(
            prior.id,
            {
              ...(payeeChanged ? { payee: prior.payee } : {}),
              ...(notesChanged ? { notes: prior.notes } : {}),
            },
            person,
          );
        }
        onSaved(restored, { legs: [] });
      },
      redo: async () => {
        const redone = await splitBudgetTransactionClient(
          prior.id,
          nextInput,
          person,
        );
        let identityAfter = redone.identity;
        if (payeeChanged || notesChanged) {
          identityAfter = await patchBudgetTransactionClient(
            prior.id,
            labelPatch,
            person,
          );
        }
        onSaved(identityAfter, { legs: redone.legs });
      },
    });
    captainCelebrateSave();
    onOpenChange(false);
    return true;
  }

  return {
    alreadySplit,
    canStartSplit,
    splitMode,
    splitParts,
    remainderCategory,
    remainderEuros,
    splitPreview,
    splitTransferBlocked,
    allowTransferRemainder,
    fieldsFrozen,
    savingSplit,
    splitHydrated,
    setSplitParts,
    setRemainderCategory,
    enterSplitMode,
    leaveSplitMode,
    handleAddPart,
    handleEqualSplit,
    handleUnsplit,
    matchReceiptFile,
    saveSplit,
  };
}
