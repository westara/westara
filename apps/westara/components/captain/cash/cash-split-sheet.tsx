"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";

import {
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CashFormSheet } from "@/components/captain/cash/cash-form-sheet";
import { showCashUndoToast } from "@/components/captain/cash/cash-undo-toast";
import { formatCashSigned } from "@/components/captain/cash/cash-wallet-face";
import { moneyCurrencySymbol } from "@/components/captain/money-amount-field";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatCashCardDay } from "@/lib/captain/bridge/bridge-cash-card-state-shared";
import {
  type CashSplitLine,
  cashSplitCategoryOptions,
  cashSplitDefaultCategory,
  cashSplitLinesState,
} from "@/lib/captain/budget/budget-cash-split-s3-shared";
import {
  cashSplitClient,
  undoLastCashSplitClient,
} from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import {
  type CashOpenWithdrawal,
  cashSplitSavedRemainderCategory,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import {
  isBudgetAccountTransferCategory,
  isBudgetCashSpentCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import { equalBudgetSplitAmounts } from "@/lib/captain/budget/budget-split-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type DraftLine = { key: string; category: string; raw: string };

function newCashSplitDraft(category: string, raw = ""): DraftLine {
  return { key: crypto.randomUUID(), category, raw };
}

/** A hand line needs a real category. Transfer and Bargeld ausgegeben are the rest, not a part. */
function isCashSplitHandLine(category: string): boolean {
  const trimmed = category.trim();
  return (
    trimmed.length > 0 &&
    !isBudgetAccountTransferCategory(trimmed) &&
    !isBudgetCashSpentCategory(trimmed)
  );
}

type CashSplitSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  withdrawal: CashOpenWithdrawal;
  /** D7: the viewer's 5 most recently used expense categories. */
  recentCategories: readonly string[];
  /** Where the unsplit rest stays: wallet (transfer) or Bargeld ausgegeben. */
  remainderCategory: string;
  /**
   * Auto-category on: the server saves a transfer rest as cash spent.
   * Default off, so the rest stays an Account transfer in the wallet.
   */
  autoCategory?: boolean;
  person: string | null;
  onSaved: () => Promise<void> | void;
};

/**
 * Undo the most recent Aufteilen step only (S3 F5 stack, server-side). Same
 * path for the toast, sheet step 2 and the Verlauf: after 45 + 30, one undo
 * removes the 30, the next one the 45.
 */
export async function undoCashSplit(input: {
  budgetTransactionId: string;
  person: string | null;
  failedMessage: string;
  onSaved: () => Promise<void> | void;
}) {
  try {
    await undoLastCashSplitClient(input.budgetTransactionId, input.person);
    await input.onSaved();
  } catch {
    toast.error(input.failedMessage);
  }
}

/**
 * S3 Aufteilen: one expense line at a time (same amount and category fields
 * as Buchung erfassen), then the result with undo. Mobile bottom sheet,
 * desktop centered dialog.
 */
export function CashSplitSheet({
  open,
  onOpenChange,
  withdrawal,
  recentCategories,
  remainderCategory,
  autoCategory = false,
  person,
  onSaved,
}: CashSplitSheetProps) {
  const t = useTranslations("cash");
  const budgetCopy = useBudgetCopy();
  const mini = budgetCopy.miniSheet;
  const { money } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const currencyCode = useBaseCurrency();
  const currencySymbol = moneyCurrencySymbol(currencyCode);
  const baseId = useId();
  const [lines, setLines] = useState<DraftLine[]>(() => {
    const options = cashSplitCategoryOptions(recentCategories);
    return [
      {
        key: baseId,
        category: cashSplitDefaultCategory(recentCategories, options),
        raw: "",
      },
    ];
  });
  const [step, setStep] = useState<1 | 2>(1);
  const [saving, setSaving] = useState(false);

  const categoryOptions = useMemo(
    () =>
      cashSplitCategoryOptions(
        recentCategories,
        lines.map((line) => line.category),
      ),
    [recentCategories, lines],
  );
  const suggestionValue = cashSplitDefaultCategory(
    recentCategories,
    categoryOptions,
  );

  const parsed: CashSplitLine[] = lines.map((line) => ({
    category: line.category,
    amount: parseBudgetMoneyInput(line.raw),
  }));
  const state = cashSplitLinesState(withdrawal.amount, parsed);
  const positive = parsed.filter((line) => (line.amount ?? 0) > 0);
  const booked = positive.filter((line) => isCashSplitHandLine(line.category));
  // A typed amount with a blank custom name must not finish: the server
  // rejects an empty category, and dropping that line would hide the amount.
  const canFinish =
    state.canFinish && positive.length > 0 && booked.length === positive.length;
  const canAdd = state.remaining > 0 && state.total > 0 && !state.tooMuch;
  const date = formatCashCardDay(withdrawal.date, formatLocale);
  const savedRemainder = cashSplitSavedRemainderCategory({
    autoRest: withdrawal.autoRest,
    autoCategory,
    remainderCategory,
  });
  const remainderInWallet = isBudgetAccountTransferCategory(savedRemainder);

  const updateLine = (key: string, patch: Partial<DraftLine>) =>
    setLines((all) =>
      all.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );

  // Snapshot at open: the lines before this split (empty on a first split).
  const previousParts = withdrawal.existingParts ?? [];
  const undo = () =>
    undoCashSplit({
      budgetTransactionId: withdrawal.budgetTransactionId,
      person,
      failedMessage: t("errors.undoFailed"),
      onSaved,
    });

  const finish = async () => {
    if (!canFinish || saving) return;
    setSaving(true);
    try {
      await cashSplitClient(
        withdrawal.budgetTransactionId,
        {
          // Open withdrawal: only the new lines (append keeps earlier legs).
          // Auto-booked rest (S4): the whole split again (replace), hand
          // lines first, the rest stays in Bargeld ausgegeben.
          mode: withdrawal.autoRest ? "replace" : "append",
          parts: [
            ...(withdrawal.autoRest ? (withdrawal.existingParts ?? []) : []),
            ...booked.map((line) => ({
              amount: line.amount as number,
              category: line.category.trim(),
              notes: null,
            })),
          ],
          remainderCategory: savedRemainder,
        },
        person,
      );
      setStep(2);
      showCashUndoToast({
        prefix: t("split.donePrefix"),
        label: money(state.total),
        undoLabel: t("actions.undo"),
        onUndo: async () => {
          await undo();
          onOpenChange(false);
        },
      });
      await onSaved();
    } catch {
      toast.error(t("errors.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const addLine = () => {
    if (!canAdd || saving) return;
    setLines((all) => [
      ...all,
      newCashSplitDraft(
        suggestionValue,
        formatBudgetMoneyInput(state.remaining),
      ),
    ]);
  };

  // The booking equal-split helper counts the remainder as one more part.
  // Here the lines are the whole withdrawal, so the rest becomes 0.
  const equalSplit = () => {
    const amounts = equalBudgetSplitAmounts(withdrawal.amount, lines.length);
    if (!amounts) return;
    setLines((all) =>
      all.map((line, index) => ({
        ...line,
        raw: formatBudgetMoneyInput(amounts[index] ?? 0),
      })),
    );
  };

  return (
    <CashFormSheet
      open={open}
      onOpenChange={onOpenChange}
      aria-label={t("split.title")}
      closeLabel={t("aria.closeSheet")}
      data-cash-split-sheet
      data-step={step}
    >
      <BudgetSheetHeader
        title={t("split.title")}
        subtitle={
          <span className="tabular-nums">
            {t("split.subtitle", { date, amount: money(withdrawal.amount) })}
          </span>
        }
      />

      {step === 1 ? (
        <BudgetSheetBody className="gap-4 px-4 py-4 md:px-6 md:py-5">
          {/* North Star live Hero Remaining countdown */}
          <div
            className="flex flex-col items-center gap-2 pt-1 pb-2"
            aria-live="polite"
            data-cash-remaining
          >
            <p
              className={cn(
                "border-b px-2 pb-1 font-mono text-3xl font-semibold tracking-tight sm:text-4xl",
                state.tooMuch
                  ? "border-[var(--captain-crimson)]/60 text-[var(--captain-crimson)]"
                  : "border-border/70 text-foreground",
              )}
            >
              <FormattedNumericText
                text={t("split.remaining", {
                  amount: formatCashSigned(state.remaining, money),
                })}
                zero="figure"
              />
            </p>
            <span className="rounded-full bg-muted/45 px-3 py-1 text-center text-xs font-medium text-muted-foreground">
              {remainderInWallet
                ? t("split.restStays")
                : t("split.remainingHelper")}
            </span>
            {state.tooMuch ? (
              <p
                role="alert"
                className="text-center text-sm font-medium text-[var(--captain-crimson)]"
              >
                {t("split.tooMuch")}
              </p>
            ) : null}
          </div>

          <div
            className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent"
            data-cash-split-lines
          >
            {lines.map((line, index) => (
              <div
                key={line.key}
                className="flex flex-col gap-2.5 px-4 py-3 md:px-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`cash-split-amount-${line.key}`}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    {lines.length > 1
                      ? `${mini.amountLabel} ${index + 1}`
                      : mini.amountLabel}
                  </label>
                  {lines.length > 1 ? (
                    <button
                      type="button"
                      className="captain-focus-ring text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                      disabled={saving}
                      onClick={() =>
                        setLines((all) =>
                          all.filter((row) => row.key !== line.key),
                        )
                      }
                    >
                      {mini.splitRemovePart}
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_8.5rem] sm:items-start">
                  <BudgetWritableCategoryField
                    id={`cash-split-category-${line.key}`}
                    fieldClassName="budget-form-field min-w-0"
                    label={mini.categoryLabel}
                    ariaLabel={mini.categoryLabel}
                    className="budget-form-select captain-touch h-11 w-full"
                    category={line.category}
                    onCategoryChange={(value) =>
                      updateLine(line.key, { category: value })
                    }
                    options={categoryOptions}
                    copy={budgetCopy}
                    flow="expense"
                    iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
                    hint={budgetCopy.categoryHint(line.category)}
                    suggestionValue={suggestionValue}
                  />
                  <div className="flex h-11 items-center gap-1 rounded-xl border border-border/70 bg-background/75 px-3 transition-colors focus-within:border-[var(--captain-gold)]/60">
                    <input
                      id={`cash-split-amount-${line.key}`}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      aria-label={
                        lines.length > 1
                          ? `${mini.amountLabel} ${index + 1} · ${currencyCode}`
                          : `${mini.amountLabel} · ${currencyCode}`
                      }
                      aria-invalid={state.tooMuch}
                      value={line.raw}
                      placeholder="0,00"
                      onChange={(event) =>
                        updateLine(line.key, { raw: event.target.value })
                      }
                      className="h-full w-full bg-transparent text-right font-mono text-base font-medium text-foreground placeholder:text-placeholder outline-none sm:text-sm"
                    />
                    <span
                      aria-hidden
                      className="shrink-0 font-mono text-sm text-muted-foreground"
                    >
                      {currencySymbol}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {lines.length >= 2 || canAdd ? (
            <div className="flex flex-wrap items-center gap-2">
              {lines.length >= 2 ? (
                <button
                  type="button"
                  className="captain-touch captain-focus-ring rounded-full border border-border/60 bg-muted/30 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:text-foreground disabled:opacity-50"
                  disabled={saving}
                  onClick={equalSplit}
                >
                  {mini.splitEqual}
                </button>
              ) : null}
              {canAdd ? (
                <button
                  type="button"
                  className={cn(
                    "captain-touch captain-focus-ring inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:text-foreground disabled:opacity-50",
                    lines.length >= 2 && "ml-auto",
                  )}
                  disabled={saving}
                  onClick={addLine}
                >
                  <Plus className="size-3.5" aria-hidden />
                  {t("split.addLine")}
                </button>
              ) : null}
            </div>
          ) : null}
        </BudgetSheetBody>
      ) : (
        <BudgetSheetBody
          className="gap-4 px-4 py-4 md:px-6 md:py-5"
          data-cash-split-result
        >
          <p className="text-sm font-medium">
            {t("split.doneToast", { amount: money(state.total) })}
          </p>
          <ul className="flex flex-col divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 text-sm md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
            {booked.map((line, index) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: result is static
                key={index}
                className="flex justify-between px-4 py-2.5 md:px-0"
              >
                <span>{budgetCopy.categoryLabel(line.category)}</span>
                <FormattedAmount
                  text={formatCashSigned(-(line.amount ?? 0), money)}
                />
              </li>
            ))}
            {state.remaining > 0 ? (
              <li className="flex justify-between px-4 py-2.5 text-muted-foreground md:px-0">
                <span>
                  {remainderInWallet
                    ? budgetCopy.categoryLabel(savedRemainder)
                    : t("categoryName")}
                </span>
                <FormattedAmount
                  text={formatCashSigned(-state.remaining, money)}
                />
              </li>
            ) : null}
          </ul>
          {state.remaining > 0 ? (
            <p className="text-sm text-muted-foreground">
              {remainderInWallet
                ? t("sheet.restInfo", { amount: money(state.remaining) })
                : t("split.remainderOpen", {
                    amount: money(state.remaining),
                  })}
            </p>
          ) : null}
          {/* "whole withdrawal open again" is only true for a first split. */}
          {previousParts.length === 0 ? (
            <p className="captain-type-meta text-muted-foreground">
              {t("split.undoHelper")}
            </p>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="min-h-11 self-start"
            onClick={async () => {
              await undo();
              onOpenChange(false);
            }}
          >
            {t("split.undo")}
          </Button>
        </BudgetSheetBody>
      )}

      <BudgetSheetFooter>
        <CaptainDecisionRow>
          {step === 1 ? (
            <Button
              type="button"
              variant="outline"
              className="captain-touch min-h-11"
              onClick={() => onOpenChange(false)}
            >
              {t("actions.cancel")}
            </Button>
          ) : null}
          <Button
            type="button"
            variant={step === 1 ? "gold" : "outline"}
            className="captain-touch min-h-11"
            onClick={step === 1 ? finish : () => onOpenChange(false)}
            disabled={step === 1 ? !canFinish || saving : false}
          >
            {t("actions.done")}
          </Button>
        </CaptainDecisionRow>
      </BudgetSheetFooter>
    </CashFormSheet>
  );
}
