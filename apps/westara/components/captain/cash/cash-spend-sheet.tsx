"use client";

import { useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";

import { BudgetMoneyAmountField } from "@/components/captain/budget/budget-money-amount-field";
import {
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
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
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import { BUDGET_BOOKING_NOTE_MAX_LEN } from "@/lib/captain/budget/budget-booking-note-shared";
import { cashSpendAmountAllowed } from "@/lib/captain/budget/budget-cash-spend-shared";
import {
  cashSplitCategoryOptions,
  cashSplitDefaultCategory,
} from "@/lib/captain/budget/budget-cash-split-s3-shared";
import { spendCashClient } from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

const FIELD_LABEL_CLASS =
  "budget-form-label text-xs font-medium tracking-normal normal-case";

type CashSpendSheetProps = {
  /** Euros still in the tin. Typing more is refused. */
  stand: number;
  person: string | null;
  recentCategories: readonly string[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void> | void;
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * One Ausgabe. Same amount, category, and remainder as Aufteilen.
 * The stand is the ceiling. No receipt step.
 */
export function CashSpendSheet({
  stand,
  person,
  recentCategories,
  onOpenChange,
  onSaved,
}: CashSpendSheetProps) {
  const t = useTranslations("cash");
  const budgetCopy = useBudgetCopy();
  const mini = budgetCopy.miniSheet;
  const { money } = useFormatBaseMoney();
  const currencyCode = useBaseCurrency();
  const currencySymbol = moneyCurrencySymbol(currencyCode);
  const uid = useId();
  const [raw, setRaw] = useState("");
  const [category, setCategory] = useState(() =>
    cashSplitDefaultCategory(
      recentCategories,
      cashSplitCategoryOptions(recentCategories),
    ),
  );
  const [date, setDate] = useState(todayIso);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const categoryOptions = useMemo(
    () => cashSplitCategoryOptions(recentCategories, [category]),
    [recentCategories, category],
  );
  const suggestionValue = cashSplitDefaultCategory(
    recentCategories,
    categoryOptions,
  );
  const parsed = parseBudgetMoneyInput(raw);
  const fullCents = Math.round(stand * 100);
  const alreadyFull =
    parsed != null && fullCents > 0 && Math.round(parsed * 100) === fullCents;
  const tooMuch =
    parsed != null && !cashSpendAmountAllowed(parsed, stand) && parsed > stand;
  const remaining =
    parsed != null && parsed > 0
      ? Math.round((stand - parsed) * 100) / 100
      : stand;
  const canFinish =
    parsed != null &&
    parsed > 0 &&
    !tooMuch &&
    category.trim().length > 0 &&
    !saving;

  const save = async () => {
    const amount = parseBudgetMoneyInput(raw);
    if (amount == null || amount <= 0 || !canFinish) return;
    setSaving(true);
    try {
      await spendCashClient(
        { amount, category, date, notes: notes.trim() || null },
        person,
      );
      toast.success(t("toast.saved"));
      onOpenChange(false);
      await onSaved();
    } catch (error) {
      const code = error instanceof CaptainFetchError ? error.code : undefined;
      if (code === "CASH_SPEND_OVER_BALANCE") {
        toast.error(t("validation.overBalance"));
      } else if (code === "CASH_SPEND_EMPTY") {
        toast.error(t("validation.empty"));
      } else if (code === "CASH_WALLET_OWN_ONLY") {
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
      aria-label={t("page.expense")}
      closeLabel={t("aria.closeSheet")}
      data-cash-spend-sheet
    >
      <BudgetSheetHeader
        title={t("page.expense")}
        subtitle={
          <span className="tabular-nums">
            {t("sheet.standLine", { amount: money(stand) })}
          </span>
        }
      />
      <BudgetSheetBody>
        <div className="budget-form-stack">
          <BudgetMoneyAmountField
            id={`${uid}-amount`}
            label={mini.amountLabel}
            currencyCode={currencyCode}
            currencySymbol={currencySymbol}
            value={raw}
            onChange={setRaw}
            format="money"
            autoFocus
            aria-invalid={tooMuch}
            className="min-w-0"
            fillLabel={
              alreadyFull || stand <= 0 ? undefined : t("sheet.fillAll")
            }
            fillAriaLabel={t("sheet.fillAllAria", { amount: money(stand) })}
            onFill={
              alreadyFull || stand <= 0
                ? undefined
                : () => setRaw(formatBudgetMoneyInput(stand))
            }
          />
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
        </div>
      </BudgetSheetBody>
      <BudgetSheetFooter className="gap-3">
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
    </CashFormSheet>
  );
}
