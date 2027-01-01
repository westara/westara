"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";
import { BudgetMoneyAmountField } from "@/components/captain/budget/budget-money-amount-field";
import {
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CaptainDeleteButton } from "@/components/captain/captain-delete-button";
import { CashFormSheet } from "@/components/captain/cash/cash-form-sheet";
import { formatCashSigned } from "@/components/captain/cash/cash-wallet-face";
import { moneyCurrencySymbol } from "@/components/captain/money-amount-field";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { invalidateBridgeSetupProgress } from "@/lib/captain/bridge/setup-progress-query-shared";
import { BUDGET_BOOKING_NOTE_MAX_LEN } from "@/lib/captain/budget/budget-booking-note-shared";
import {
  cashSplitCategoryOptions,
  cashSplitDefaultCategory,
} from "@/lib/captain/budget/budget-cash-split-s3-shared";
import {
  type BudgetCategoryOption,
  isBudgetCashSpentCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import {
  BudgetTransactionApiError,
  createBudgetTransactionClient,
  deleteBudgetTransactionClient,
  patchBudgetTransactionClient,
} from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

const FIELD_LABEL_CLASS =
  "budget-form-label text-xs font-medium tracking-normal normal-case";

const NO_RECENT_CATEGORIES: readonly string[] = [];

export type CashExpenseSheetMode =
  | { kind: "create"; flow: "expense" }
  | { kind: "edit"; row: BudgetTransactionRow }
  | { kind: "category"; row: BudgetTransactionRow };

type CashExpenseSheetProps = {
  mode: CashExpenseSheetMode;
  walletAccountId: string;
  person: string | null;
  recentCategories?: readonly string[];
  /** Euros still in the tin. Shown under the title. */
  stand?: number;
  /** Edit ceiling: stand plus the amount already booked on this row. */
  ceiling?: number;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void> | void;
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Keep a booked "Bargeld ausgegeben" visible. It is not offered for a new Ausgabe. */
function expenseCategoryOptions(
  category: string,
  recent: readonly string[],
): BudgetCategoryOption[] {
  const options = cashSplitCategoryOptions(recent, [category]);
  if (
    category &&
    isBudgetCashSpentCategory(category) &&
    !options.some((option) => option.value === category)
  ) {
    return [
      {
        value: category,
        defaultKind: "variable",
        defaultRecurrence: "monthly",
        hint: "",
      },
      ...options,
    ];
  }
  return options;
}

/** Ausgabe bearbeiten / Kategorie ändern. Same fields as Aufteilen. */
export function CashExpenseSheet({
  mode,
  walletAccountId,
  person,
  recentCategories = NO_RECENT_CATEGORIES,
  stand,
  ceiling,
  onOpenChange,
  onSaved,
}: CashExpenseSheetProps) {
  const t = useTranslations("cash");
  const budgetCopy = useBudgetCopy();
  const mini = budgetCopy.miniSheet;
  const { money } = useFormatBaseMoney();
  const currencyCode = useBaseCurrency();
  const currencySymbol = moneyCurrencySymbol(currencyCode);
  const row = mode.kind === "create" ? null : mode.row;
  const categoryOnly = mode.kind === "category";
  const uid = useId();
  const queryClient = useQueryClient();
  const [raw, setRaw] = useState(
    row ? formatBudgetMoneyInput(Math.abs(row.amount)) : "",
  );
  const isMobile = useIsMobile();
  const [category, setCategory] = useState(
    row?.category?.trim()
      ? row.category
      : cashSplitDefaultCategory(
          recentCategories,
          cashSplitCategoryOptions(recentCategories),
        ),
  );
  const [date, setDate] = useState(row?.date.slice(0, 10) ?? todayIso());
  const [notes, setNotes] = useState(row?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const categoryOptions = useMemo(
    () => expenseCategoryOptions(category, recentCategories),
    [category, recentCategories],
  );
  const suggestionValue = cashSplitDefaultCategory(
    recentCategories,
    categoryOptions,
  );
  const parsed = parseBudgetMoneyInput(raw);
  const cap = ceiling ?? stand ?? null;
  const fullCents = cap == null ? 0 : Math.round(cap * 100);
  const alreadyFull =
    parsed != null && fullCents > 0 && Math.round(parsed * 100) === fullCents;
  const tooMuch =
    !categoryOnly &&
    cap != null &&
    parsed != null &&
    Math.round(parsed * 100) > Math.round(cap * 100);
  const remaining =
    cap == null
      ? null
      : parsed != null && parsed > 0
        ? Math.round((cap - parsed) * 100) / 100
        : cap;
  const canFinish =
    category.trim().length > 0 &&
    !saving &&
    (categoryOnly || (parsed != null && parsed > 0 && !tooMuch));

  const title =
    mode.kind === "category"
      ? t("page.changeCategory")
      : mode.kind === "edit"
        ? t("page.editExpense")
        : t("page.expense");

  const save = async () => {
    const amount = parseBudgetMoneyInput(raw);
    if (!canFinish) return;
    if (!categoryOnly && (amount == null || amount <= 0)) return;
    setSaving(true);
    try {
      if (mode.kind === "create") {
        await createBudgetTransactionClient(
          {
            date,
            amount: amount ?? 0,
            flow: "expense",
            category,
            notes: notes.trim() || null,
            payee: t("page.expense"),
            accountId: walletAccountId,
          },
          person,
        );
        void invalidateBridgeSetupProgress(queryClient);
      } else if (mode.kind === "category") {
        await patchBudgetTransactionClient(mode.row.id, { category }, person);
      } else {
        await patchBudgetTransactionClient(
          mode.row.id,
          {
            amount: amount ?? mode.row.amount,
            category,
            date,
            notes: notes.trim() || null,
          },
          person,
        );
      }
      toast.success(t("toast.saved"));
      onOpenChange(false);
      invalidateCaptainBarStats(queryClient);
      await onSaved();
    } catch (err) {
      if (
        err instanceof BudgetTransactionApiError &&
        err.code === "CASH_WALLET_OWN_ONLY"
      ) {
        toast.error(t("toast.walletOwnOnly"));
      } else {
        toast.error(t("toast.error"));
      }
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!row) return;
    setSaving(true);
    try {
      await deleteBudgetTransactionClient(row.id, person);
      toast.success(
        row.flow === "income" ? t("page.deletedDeposit") : t("page.deleted"),
      );
      onOpenChange(false);
      invalidateCaptainBarStats(queryClient);
      await onSaved();
    } catch (err) {
      if (
        err instanceof BudgetTransactionApiError &&
        err.code === "CASH_WALLET_OWN_ONLY"
      ) {
        toast.error(t("toast.walletOwnOnly"));
      } else {
        toast.error(t("toast.error"));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <CashFormSheet
      open
      onOpenChange={onOpenChange}
      aria-label={title}
      closeLabel={t("aria.closeSheet")}
      data-cash-expense-sheet
    >
      <BudgetSheetHeader
        title={title}
        subtitle={
          stand != null ? (
            <span className="tabular-nums">
              {t("sheet.standLine", { amount: money(stand) })}
            </span>
          ) : undefined
        }
      />
      <BudgetSheetBody>
        <div className="budget-form-stack">
          {categoryOnly ? null : (
            <BudgetMoneyAmountField
              id={`${uid}-amount`}
              label={mini.amountLabel}
              currencyCode={currencyCode}
              currencySymbol={currencySymbol}
              value={raw}
              onChange={setRaw}
              format="money"
              autoFocus={!isMobile}
              aria-invalid={tooMuch}
              className="min-w-0"
              fillLabel={
                alreadyFull || fullCents <= 0 ? undefined : t("sheet.fillAll")
              }
              fillAriaLabel={
                cap == null
                  ? undefined
                  : t("sheet.fillAllAria", { amount: money(cap) })
              }
              onFill={
                alreadyFull || cap == null || fullCents <= 0
                  ? undefined
                  : () => setRaw(formatBudgetMoneyInput(cap))
              }
            />
          )}
          <BudgetWritableCategoryField
            id={`${uid}-category`}
            fieldClassName="budget-form-field min-w-0"
            label={mini.categoryLabel}
            ariaLabel={mini.categoryLabel}
            className="budget-form-select captain-touch h-11 w-full"
            category={category}
            onCategoryChange={setCategory}
            options={categoryOptions}
            copy={budgetCopy}
            flow="expense"
            iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
            hint={budgetCopy.categoryHint(category)}
            suggestionValue={suggestionValue}
          />
          {categoryOnly ? null : (
            <>
              <div className="budget-form-field min-w-0">
                <Label htmlFor={`${uid}-date`} className={FIELD_LABEL_CLASS}>
                  {t("page.date")}
                </Label>
                <LocaleDateInput
                  id={`${uid}-date`}
                  value={date}
                  onChange={setDate}
                  className="budget-form-input h-11"
                />
              </div>
              <div className="budget-form-field min-w-0">
                <Label htmlFor={`${uid}-note`} className={FIELD_LABEL_CLASS}>
                  {t("page.note")}
                </Label>
                <Textarea
                  id={`${uid}-note`}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  className="budget-form-textarea budget-form-textarea--note w-full"
                  rows={1}
                  maxLength={BUDGET_BOOKING_NOTE_MAX_LEN}
                />
              </div>
            </>
          )}
        </div>
      </BudgetSheetBody>
      <BudgetSheetFooter className="gap-3">
        {remaining != null && !categoryOnly ? (
          <div
            className="flex flex-col gap-1"
            aria-live="polite"
            data-cash-remaining
          >
            <span
              className={cn(
                "text-base font-semibold sm:text-sm",
                tooMuch ? "text-[var(--captain-crimson)]" : "text-foreground",
              )}
            >
              <FormattedNumericText
                text={t("split.remaining", {
                  amount: formatCashSigned(remaining, money),
                })}
                zero="figure"
              />
            </span>
            <span className="captain-type-meta text-muted-foreground">
              {t("split.restStays")}
            </span>
            {tooMuch ? (
              <p role="alert" className="text-sm text-[var(--captain-crimson)]">
                {t("validation.overBalance")}
              </p>
            ) : null}
          </div>
        ) : null}
        {mode.kind === "edit" ? (
          <CaptainDeleteButton
            onClick={() => setConfirmDelete(true)}
            disabled={saving}
          >
            {t("page.delete")}
          </CaptainDeleteButton>
        ) : null}
        <CaptainDecisionRow>
          <Button
            type="button"
            variant="outline"
            className="captain-touch min-h-11"
            onClick={() => onOpenChange(false)}
          >
            {t("actions.cancel")}
          </Button>
          <Button
            type="button"
            variant="gold"
            className="captain-touch min-h-11"
            onClick={() => void save()}
            disabled={!canFinish}
          >
            {t("actions.done")}
          </Button>
        </CaptainDecisionRow>
      </BudgetSheetFooter>
      <CaptainConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("page.deleteConfirm")}
        description={row ? formatCashSigned(row.amount, money) : null}
        confirmLabel={t("page.delete")}
        cancelLabel={t("actions.cancel")}
        variant="destructive"
        loading={saving}
        onConfirm={() => remove().finally(() => setConfirmDelete(false))}
      />
    </CashFormSheet>
  );
}
