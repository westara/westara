"use client";

import { BookmarkPlus, Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  type BudgetRuleDuplicateAction,
  BudgetRuleDuplicateDialog,
} from "@/components/captain/budget/budget-rule-duplicate-dialog";
import {
  type BudgetRuleFormSavedMeta,
  BudgetRuleFormSheet,
} from "@/components/captain/budget/budget-rule-form-sheet";
import { Button } from "@/components/ui/button";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useUndoStack } from "@/hooks/use-undo-stack";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  budgetRuleDuplicateFromUnknown,
  createBudgetRuleClient,
} from "@/lib/captain/budget/budget-rules-client-shared";
import {
  type BudgetRuleRow,
  budgetRuleMatchPayee,
  budgetRulesPageHref,
  payeeContainsFromDescription,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  reapplyBudgetRuleApplyChanges,
  restoreBudgetRuleApplyChanges,
} from "@/lib/captain/budget/budget-rules-undo-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { captainResultNotesFromRunOn } from "@/lib/captain/toast/captain-result-toast-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type BudgetSaveAsRuleButtonProps = {
  payee: string;
  /** Original bank text when a rule already rewrote the visible payee. */
  bankPayee?: string | null;
  category: string;
  flow: BudgetFlow;
  amount?: number | null;
  className?: string;
  size?: "default" | "sm";
  variant?: "default" | "outline" | "ghost";
  /**
   * `instant` — one-click save (import review).
   * `confirm` — full draft sheet (Autopilot / import).
   * Booking edit uses BudgetMerkenInline and saves with the sheet.
   */
  mode?: "instant" | "confirm";
  /**
   * Instant mode only: when true, constrain rule to this transaction's amount.
   * Prefer false for bulk import so varying amounts still match.
   */
  constrainAmount?: boolean;
  /** When true, show calm "remembered" state instead of the save button. */
  remembered?: boolean;
  /** Called with the newly created rule so callers can apply it immediately. */
  onSaved?: (rule: BudgetRuleRow, meta?: BudgetRuleFormSavedMeta) => void;
  /** Parent sheet should stay put while the Merken confirm sheet is open. */
  onConfirmOpenChange?: (open: boolean) => void;
  /**
   * One short “Remembered” toast. Skip the long household toast, undo strip,
   * and stacked apply messages.
   */
  quietFeedback?: boolean;
  /** When false, remembered state has no Autopilot deep-link (stay on this page). */
  allowAdjust?: boolean;
};

export function BudgetSaveAsRuleButton({
  payee,
  bankPayee,
  category,
  flow,
  amount,
  className,
  size = "sm",
  variant = "outline",
  mode = "instant",
  constrainAmount = true,
  remembered = false,
  onSaved,
  onConfirmOpenChange,
  quietFeedback = false,
  allowAdjust = true,
}: BudgetSaveAsRuleButtonProps) {
  const router = useRouter();
  const copy = useFamilyWealthCopy();
  const budgetCopy = useBudgetCopy();
  const autopilotCopy = useBudgetAutopilotCopy();
  const { push: pushUndo } = useUndoStack();
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpenState] = useState(false);
  const [savedRuleId, setSavedRuleId] = useState<string | null>(null);
  const [duplicateRuleId, setDuplicateRuleId] = useState<string | null>(null);
  const [duplicateBusy, setDuplicateBusy] = useState(false);
  const matchPayee = budgetRuleMatchPayee({ payee, bankPayee });
  const payeeToken = payeeContainsFromDescription(matchPayee);
  const showRemembered = remembered || savedRuleId != null;

  function setConfirmOpen(open: boolean) {
    setConfirmOpenState(open);
    onConfirmOpenChange?.(open);
  }

  function openRulePage(ruleId: string, edit = false) {
    router.push(budgetRulesPageHref(ruleId, { focus: true, edit }));
  }

  function showSavedToast(row: BudgetRuleRow, meta?: BudgetRuleFormSavedMeta) {
    const summary = autopilotCopy.ruleSummary(row);
    const rangeLabel = autopilotCopy.amountRangeLabel(
      row.amountMin,
      row.amountMax,
    );
    const amountPart = rangeLabel ?? autopilotCopy.anyAmount;
    const applied =
      meta && meta.appliedCount > 0
        ? meta.appliedCount === 1
          ? autopilotCopy.toast.appliedOne
          : autopilotCopy.toast.appliedMany(meta.appliedCount)
        : null;

    if (quietFeedback) {
      if (meta && meta.appliedCount > 0) {
        toast.success(
          meta.appliedCount === 1
            ? autopilotCopy.toast.appliedOne
            : autopilotCopy.toast.appliedMany(meta.appliedCount),
        );
        return;
      }
      toast.success(autopilotCopy.toast.saved);
      return;
    }

    if (meta && meta.changes.length > 0) {
      // Undo strip owns confirmation when retroactive apply produced changes.
      const label =
        meta.changes.length === 1
          ? autopilotCopy.toast.undoApplyLabel
          : autopilotCopy.toast.undoApplyLabelCount(meta.changes.length);
      pushUndo({
        id: crypto.randomUUID(),
        label,
        payload: meta.changes,
        undo: async () => {
          await restoreBudgetRuleApplyChanges(meta.changes);
        },
        redo: async () => {
          await reapplyBudgetRuleApplyChanges(meta.changes);
        },
      });
      return;
    }

    const savedNotes = applied
      ? [summary, `${amountPart}. ${applied}`]
      : captainResultNotesFromRunOn(
          autopilotCopy.ruleSavedDescriptionWithSummary(
            copy.ruleSavedToastDescription,
            `${summary} · ${amountPart}`,
          ),
        );
    showCaptainResultToast(
      {
        tone: "success",
        title: copy.ruleSavedToast,
        notes: savedNotes,
        actionLabel: autopilotCopy.saveButton.viewRule,
      },
      { onAction: () => openRulePage(row.id) },
    );
  }

  async function handleInstantSave() {
    if (!payeeToken || payeeToken.length < 2) {
      toast.error(autopilotCopy.toast.payeeRequired);
      return;
    }
    if (!category) {
      toast.error(budgetCopy.toast.pickCategoryForRule);
      return;
    }

    await withBusy(setSaving, async () => {
      try {
        const { row } = await createBudgetRuleClient({
          payeeContains: payeeToken,
          category,
          flow,
          amountMin:
            constrainAmount && amount != null && amount > 0 ? amount : null,
          amountMax:
            constrainAmount && amount != null && amount > 0 ? amount : null,
          source: "merken",
        });
        setSavedRuleId(row.id);
        toast.success(autopilotCopy.toast.saved);
        onSaved?.(row);
      } catch (err) {
        const duplicate = budgetRuleDuplicateFromUnknown(err);
        if (duplicate) {
          setDuplicateRuleId(duplicate.existingRuleId);
          return;
        }
        toast.error(autopilotCopy.toast.saveFailed);
      }
    });
  }

  async function handleDuplicateAction(action: BudgetRuleDuplicateAction) {
    const existingId = duplicateRuleId;
    if (!existingId) return;
    if (action === "cancel") {
      setDuplicateRuleId(null);
      return;
    }
    if (action === "open") {
      setDuplicateRuleId(null);
      openRulePage(existingId, true);
      return;
    }
    await withBusy(setDuplicateBusy, async () => {
      try {
        const { row } = await createBudgetRuleClient({
          payeeContains: payeeToken,
          category,
          flow,
          amountMin:
            constrainAmount && amount != null && amount > 0 ? amount : null,
          amountMax:
            constrainAmount && amount != null && amount > 0 ? amount : null,
          source: "merken",
          onConflict: "update_existing",
        });
        setDuplicateRuleId(null);
        setSavedRuleId(row.id);
        toast.success(autopilotCopy.toast.updated);
        onSaved?.(row);
      } catch {
        toast.error(autopilotCopy.toast.saveFailed);
      }
    });
  }

  function handleClick() {
    if (!payeeToken || payeeToken.length < 2) {
      toast.error(autopilotCopy.toast.payeeRequired);
      return;
    }
    if (!category) {
      toast.error(budgetCopy.toast.pickCategoryForRule);
      return;
    }
    if (mode === "confirm") {
      setConfirmOpen(true);
      return;
    }
    void handleInstantSave();
  }

  function handleConfirmSaved(
    row: BudgetRuleRow,
    meta?: BudgetRuleFormSavedMeta,
  ) {
    setSavedRuleId(row.id);
    showSavedToast(row, meta);
    onSaved?.(row, meta);
  }

  const rememberedMark = (
    <span
      className="inline-flex items-center gap-1 captain-type-meta text-muted-foreground"
      title={autopilotCopy.rememberedTitle}
    >
      <Check className="size-3.5" aria-hidden />
      <span>{autopilotCopy.remembered}</span>
      {allowAdjust && savedRuleId ? (
        <button
          type="button"
          className="ml-0.5 captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          onClick={() => openRulePage(savedRuleId, true)}
        >
          {autopilotCopy.saveButton.adjust}
        </button>
      ) : null}
    </span>
  );

  if (showRemembered) {
    return rememberedMark;
  }

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={saving || !payeeToken}
        className={cn(
          "captain-touch gap-1.5",
          variant === "ghost"
            ? "h-11 px-0 captain-type-meta font-normal text-muted-foreground hover:bg-transparent hover:text-foreground sm:h-8"
            : "border-[var(--captain-gold)]/25 text-[var(--captain-gold-dim)] hover:border-[var(--captain-gold)]/40 hover:bg-[var(--captain-gold)]/6 hover:text-[var(--captain-gold)]",
          className,
        )}
        onClick={handleClick}
        aria-label={autopilotCopy.saveButton.aria}
        title={autopilotCopy.saveButton.hint}
      >
        {saving ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <BookmarkPlus className="size-3.5" aria-hidden />
        )}
        {autopilotCopy.saveButton.label}
      </Button>
      {mode === "confirm" ? (
        <BudgetRuleFormSheet
          open={confirmOpen}
          mode="create"
          sourcePayee={payee}
          initialPayee={payeeToken}
          initialCategory={category}
          initialFlow={flow}
          initialAmount={amount}
          initialAmountMode="any"
          showApplyPast
          suppressSuccessToast
          onOpenChange={setConfirmOpen}
          onSaved={handleConfirmSaved}
        />
      ) : null}
      <BudgetRuleDuplicateDialog
        open={duplicateRuleId != null}
        onOpenChange={(next) => {
          if (!next) setDuplicateRuleId(null);
        }}
        loading={duplicateBusy}
        onAction={(action) => void handleDuplicateAction(action)}
      />
    </>
  );
}
