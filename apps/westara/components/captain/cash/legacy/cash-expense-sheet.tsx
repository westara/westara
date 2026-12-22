"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  BUDGET_CASH_SPENT_CATEGORY,
  BUDGET_EXPENSE_CATEGORY_OPTIONS,
} from "@/lib/captain/budget/budget-categories-shared";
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

export type CashExpenseSheetMode =
  | { kind: "create"; flow: "expense" | "income" }
  | { kind: "edit"; row: BudgetTransactionRow }
  | { kind: "category"; row: BudgetTransactionRow };

type CashExpenseSheetProps = {
  mode: CashExpenseSheetMode;
  walletAccountId: string;
  person: string | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void> | void;
};

/** Categories offered for cash: expense options plus "Bargeld ausgegeben". */
export function cashCategoryOptions(): string[] {
  return [
    ...new Set([
      BUDGET_CASH_SPENT_CATEGORY,
      ...BUDGET_EXPENSE_CATEGORY_OPTIONS.map((option) => option.value),
    ]),
  ];
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Ausgabe / Bargeld hinzufügen / Ausgabe bearbeiten / Kategorie ändern. */
export function CashExpenseSheet({
  mode,
  walletAccountId,
  person,
  onOpenChange,
  onSaved,
}: CashExpenseSheetProps) {
  const t = useTranslations("cash");
  const budgetCopy = useBudgetCopy();
  const row = mode.kind === "create" ? null : mode.row;
  const income = mode.kind === "create" ? mode.flow === "income" : false;
  const [raw, setRaw] = useState(
    row ? formatBudgetMoneyInput(Math.abs(row.amount)) : "",
  );
  const [category, setCategory] = useState(
    row?.category ?? BUDGET_CASH_SPENT_CATEGORY,
  );
  const [date, setDate] = useState(row?.date.slice(0, 10) ?? todayIso());
  const [notes, setNotes] = useState(row?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const categoryOnly = mode.kind === "category";
  const uid = useId();

  const title =
    mode.kind === "category"
      ? t("page.changeCategory")
      : mode.kind === "edit"
        ? t("page.editExpense")
        : income
          ? t("page.addCash")
          : t("page.expense");

  const save = async () => {
    const amount = parseBudgetMoneyInput(raw);
    if (!categoryOnly && (amount == null || amount <= 0)) {
      toast.error(t("validation.empty"));
      return;
    }
    setSaving(true);
    try {
      if (mode.kind === "create") {
        await createBudgetTransactionClient(
          {
            date,
            amount: amount ?? 0,
            flow: income ? "income" : "expense",
            category: income ? BUDGET_ACCOUNT_TRANSFER_CATEGORY : category,
            notes: notes.trim() || null,
            payee: income ? t("page.addCash") : t("page.expense"),
            accountId: walletAccountId,
          },
          person,
        );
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
    // Two-step delete (Probus #72 S2): first tap asks, second tap deletes.
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await deleteBudgetTransactionClient(row.id, person);
      toast.success(
        row.flow === "income" ? t("page.deletedDeposit") : t("page.deleted"),
      );
      onOpenChange(false);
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
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-w-lg">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="sr-only">{title}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-4">
          {categoryOnly ? null : (
            <label
              className="flex flex-col gap-1 text-sm"
              htmlFor={`${uid}-amountLabel`}
            >
              {t("sheet.amountLabel")}
              <Input
                id={`${uid}-amountLabel`}
                inputMode="decimal"
                value={raw}
                onChange={(event) => setRaw(event.target.value)}
                className="font-mono tabular-nums"
                autoFocus
              />
            </label>
          )}
          {income ? null : (
            <label
              className="flex flex-col gap-1 text-sm"
              htmlFor={`${uid}-category`}
            >
              {t("page.category")}
              <select
                id={`${uid}-category`}
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="min-h-11 rounded-md border border-border bg-background px-3"
              >
                {cashCategoryOptions().map((value) => (
                  <option key={value} value={value}>
                    {budgetCopy.categoryLabel(value)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {categoryOnly ? null : (
            <>
              <label
                className="flex flex-col gap-1 text-sm"
                htmlFor={`${uid}-date`}
              >
                {t("page.date")}
                <LocaleDateInput
                  id={`${uid}-date`}
                  value={date}
                  onChange={setDate}
                />
              </label>
              <label
                className="flex flex-col gap-1 text-sm"
                htmlFor={`${uid}-note`}
              >
                {t("page.note")}
                <Textarea
                  id={`${uid}-note`}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={2}
                />
              </label>
            </>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            {mode.kind === "edit" ? (
              <Button
                type="button"
                variant={confirmDelete ? "destructive" : "ghost"}
                className="min-h-11"
                onClick={remove}
                disabled={saving}
              >
                {confirmDelete ? t("page.deleteConfirm") : t("page.delete")}
              </Button>
            ) : (
              <span />
            )}
            <Button
              type="button"
              className="min-h-11"
              onClick={save}
              disabled={saving}
            >
              {t("sheet.save")}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
